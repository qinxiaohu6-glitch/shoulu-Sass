import { LAUNCH_PLATFORMS } from '~~/shared/content/launch-platforms'
import { withProductNotes } from '~~/shared/content/product-notes'
import { hasChineseCopy } from '~~/shared/utils/catalog'
import { findSpotlightListing } from '~~/shared/utils/spotlight-listing'
import { isReservedProductSlug, localizedPublicPath } from '~~/shared/utils/product-routes'
import { sections, sitemapEntry, substantive, type MapName } from '~~/shared/utils/seo-index'
import { comparisonSets } from '~~/shared/content/tool-comparisons'
import { indexCategories, listDirectoryTools } from './directory'
import { loadOverrides } from './overrides'
import { publicTool, type PublicToolRow } from './submissions'
import { listPublished } from './spotlights'
import type { Db } from './db'

export const origin = 'https://dirtool.com'
export async function searchIndex(db: Db, includeReviews = false) {
  // Avoid loading every full review when only generating a directory of URLs.
  // D1 extracts just the pieces used by the publication and lastmod checks.
  const content = includeReviews ? 'detail_en, detail_zh' : `CASE
    WHEN slug = 'unionuser' THEN detail_en
    WHEN json_valid(detail_en) THEN json_object(
      'features', json_extract(detail_en,'$.features'),
      'overview', json_extract(detail_en,'$.overview'),
      'content_modified', json_extract(detail_en,'$.content_modified'),
      'reviewed_on', json_extract(detail_en,'$.reviewed_on'))
    ELSE '' END AS detail_en, '' AS detail_zh`
  const [catalog, submitted, overrides, categories] = await Promise.all([
    listDirectoryTools(db),
    db.prepare(`SELECT slug, url, name, short, long_desc, category, tags, listing_type, status,
      plan, paid_at, created_at, reviewed_at, link_follow, maker, ${content},
      '' AS logo FROM submissions WHERE status='approved' AND listing_type IN ('website','app')
      ORDER BY created_at DESC`).all<PublicToolRow>(),
    loadOverrides(db), indexCategories(db),
  ])
  const hidden = new Set(overrides.hidden)
  const all = [...submitted.results.map(row => publicTool(row)), ...catalog]
  const items = [...new Map(all.filter(t => t.status === 'approved' && !hidden.has(t.slug)
    && !isReservedProductSlug(t.slug) && /^[a-z0-9_-]+$/.test(t.slug))
    .map(t => [t.slug, withProductNotes(t)])).values()]
  const sites = items.filter(t => t.listing_type !== 'app')
  const counts = new Map<string, number>()
  for (const t of sites) counts.set(t.category, (counts.get(t.category) ?? 0) + 1)
  return {
    items, sites, comparisons: comparisonSets(sites),
    categories: categories.filter(c => c.status !== 'deleted' && (counts.get(c.slug) ?? 0) >= 3),
  }
}

export async function sitemapPart(db: Db, name: MapName) {
  const links = new Map<string, string>()
  function add(path: string, translated = true, date = '', indexable = true) {
    for (const url of translated ? [path, path === '/' ? '/zh' : '/zh' + path] : [path]) {
      if (sitemapEntry(url, indexable, localizedPublicPath(url))) links.set(url, /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '')
    }
  }
  const { items, sites, comparisons, categories } = await searchIndex(db)
  if (name === 'core') {
    for (const path of sections) add(path)
    for (const article of await listPublished(db)) {
      if (findSpotlightListing(article.listingSlug, article.productUrl, sites)) add('/spotlights/' + article.slug, false, article.publishedAt)
    }
  } else if (name === 'products') {
    for (const tool of items) {
      const app = tool.listing_type === 'app'
      const ok = substantive(tool.short_en, tool.detail_en?.overview || tool.long_en, tool.detail_en?.features?.length)
      add((app ? '/apps/' : '/products/') + tool.slug, !app && hasChineseCopy(tool),
        tool.detail_en?.content_modified || tool.detail_en?.reviewed_on || tool.created_at, ok)
    }
  } else if (name === 'categories') {
    for (const c of categories) add('/categories/' + c.slug)
  } else {
    for (const platform of LAUNCH_PLATFORMS) add('/alternatives/' + platform.slug)
    for (const c of comparisons) add('/alternatives/' + c.subject.slug, false)
  }
  return [...links].map(([path, date]) => '<url><loc>' + origin + path + '</loc>' +
    (date ? '<lastmod>' + date + '</lastmod>' : '') + '</url>').join('')
}

export function xml(kind: 'sitemapindex' | 'urlset', body: string) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<' + kind +
    ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + body + '</' + kind + '>'
}
