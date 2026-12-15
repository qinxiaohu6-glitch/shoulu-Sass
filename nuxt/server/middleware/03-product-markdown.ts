/**
 * /products/:slug.md — the same facts as the product page, in markdown.
 * Hidden and missing listings answer the same status the HTML page does.
 *
 * This is middleware, not `routes/products/[slug].md.ts`. On Nitro 2 that
 * filename matches every `/products/:slug` and the HTML page never runs.
 * A non-markdown path returns nothing so the Nuxt page can handle it.
 */
import { productMarkdown } from '~~/shared/utils/product-markdown'
import { productMarkdownSlug } from '~~/shared/utils/product-markdown-route'
import { publicProductName } from '~~/shared/utils/public-name'
import { localizeCategory, localizeTool, categories as catalogCategories } from '~~/shared/utils/catalog'
import { useDb } from '../utils/db'
import { productProfile } from '~~/shared/utils/product-profile'
import { withProductNotes } from '~~/shared/content/product-notes'
import { productPicks } from '../utils/product-picks'
import { getDirectoryTool, indexCategories } from '../utils/directory'
import { isHidden } from '../utils/overrides'
import { getPublicBySlug, publicTool } from '../utils/submissions'

export default defineEventHandler(async (event) => {
  const slug = productMarkdownSlug(getRequestURL(event).pathname)
  if (!slug) return

  const db = await useDb(event)
  if (await isHidden(db, slug)) {
    setResponseStatus(event, 410)
    return 'This listing has been removed'
  }

  const hit = await getDirectoryTool(db, slug)
  let tool = hit?.tool
  if (!tool) {
    const row = await getPublicBySlug(db, slug)
    if (!row) {
      setResponseStatus(event, 404)
      return 'No such product'
    }
    tool = publicTool(row)
  }

  const localized = productProfile(localizeTool(withProductNotes(tool), 'en'))
  const [picks, categoryRows] = await Promise.all([
    productPicks(db, tool).catch(() => ({ related: [] })),
    indexCategories(db).catch(() => catalogCategories),
  ])
  const category = categoryRows.find((row) => row.slug === tool!.category)
  const categoryName = category ? localizeCategory(category, 'en').name : tool.category
  const related = picks.related
    .map((entry) => {
      const view = localizeTool(entry, 'en')
      return { name: view.name, slug: view.slug, short: view.short }
    })

  setHeader(event, 'content-type', 'text/markdown; charset=utf-8')
  setHeader(event, 'cache-control', 'no-store')
  return productMarkdown({
    name: publicProductName(localized.name),
    short: localized.short,
    long: localized.long,
    url: localized.url,
    category: categoryName,
    maker: localized.makerName,
    features: localized.detail.features,
    pricingLabel: localized.detail.pricing?.label ?? '',
    pricingUrl: localized.detail.pricing?.url ?? '',
    related,
  })
})
