/**
 * Detail-page listings without the full directory body.
 *
 * The product page needs at most six same-category cards and five board
 * picks. Spotlight and collection pages need the listings they already named.
 * None of those pages need `long_desc` or editorial JSON for the other rows.
 *
 * Ordering still walks every published website row, because paid / featured /
 * weight / "newest first" is defined on the whole list. That walk reads the
 * ordering columns only. Names and logos are loaded afterwards, and only for
 * the slugs that will be rendered.
 */

import type { Tool } from '../../shared/types/catalog.ts'
import { tools, localizeTool, isoWeekId } from '../../shared/utils/catalog.ts'
import {
  detailDirectory,
  listingCard,
  popularPicks,
  relatedListings,
} from '../../shared/utils/directory-picks.ts'
import { findSpotlightListing } from '../../shared/utils/spotlight-listing.ts'
import { rankOpenWeek } from '../../shared/utils/weekly-board.ts'
import { readWeekVotes } from './archive.ts'
import type { Db } from './db.ts'
import { loadEligibleListedAt } from './eligible-listings.ts'
import { EMPTY_OVERRIDES, loadOverrides } from './overrides.ts'
import {
  listPublishedWebsiteIndex,
  listWebsiteCardsBySlug,
  publicToolCard,
  type WebsiteCardRow,
  type WebsiteIndexRow,
} from './submissions.ts'

export type ListingLookup = {
  listingSlug: string
  productUrl: string
}

export type ListingLookupMode = 'detail' | 'slug'

function indexCard(row: WebsiteIndexRow): Tool {
  return publicToolCard({
    slug: row.slug,
    url: row.url,
    category: row.category,
    plan: row.plan,
    paid_at: row.paid_at,
    created_at: row.created_at,
    name: '',
    short: '',
    logo: '',
    tags: '[]',
    maker: '',
    status: 'approved',
    listing_type: 'website',
  })
}

async function publishedIndex(db: Db): Promise<WebsiteIndexRow[]> {
  try {
    return await listPublishedWebsiteIndex(db)
  } catch (err) {
    console.error('[directory] submission index', err)
    return []
  }
}

async function openWeekRanking(db: Db): Promise<{ slug: string; votes: number }[]> {
  try {
    const eligible = await loadEligibleListedAt(db)
    return rankOpenWeek(await readWeekVotes(db, isoWeekId()), eligible).filter((row) => row.votes > 0)
  } catch (err) {
    console.error('[directory] open week', err)
    return []
  }
}

function submissionSlug(entry: { slug: string; listing_type?: string }, known: Set<string>): boolean {
  return entry.listing_type === 'website' && known.has(entry.slug)
}

/**
 * Related and popular cards for one product page.
 *
 * `category` is the category of the listing being viewed, after the directory
 * overlay has resolved it — the same value the page used to filter on.
 */
export async function loadDetailPicks(
  db: Db,
  input: { slug: string; category: string; today?: string },
): Promise<{ related: Tool[]; popular: Tool[] }> {
  const overrides = await loadOverrides(db).catch(() => EMPTY_OVERRIDES)
  const [index, ranking] = await Promise.all([publishedIndex(db), openWeekRanking(db)])
  const known = new Set(index.map((row) => row.slug))
  const submitted = index.map((row) => localizeTool(indexCard(row), 'en'))
  const directory = detailDirectory('en', overrides, submitted, input.today)
  const relatedEntries = relatedListings(directory, input.slug, input.category)
  const popularEntries = popularPicks(directory, ranking, input.slug)
  const needed = [...new Set(
    [...relatedEntries, ...popularEntries]
      .filter((entry) => submissionSlug(entry, known))
      .map((entry) => entry.slug),
  )]
  const cards = new Map<string, Tool>()
  if (needed.length) {
    try {
      const rows = await listWebsiteCardsBySlug(db, needed)
      for (const row of rows) cards.set(row.slug, publicToolCard(row))
    } catch (err) {
      console.error('[directory] pick cards', err)
    }
  }

  const project = (entry: (typeof relatedEntries)[number]): Tool | null => {
    if (submissionSlug(entry, known)) return cards.get(entry.slug) ?? null
    const seed = tools.find((tool) => tool.slug === entry.slug)
    return seed ? listingCard(seed) : null
  }

  return {
    related: relatedEntries.map(project).filter((tool): tool is Tool => Boolean(tool)),
    popular: popularEntries.map(project).filter((tool): tool is Tool => Boolean(tool)),
  }
}

async function weekVotesFor(db: Db, slugs: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (!slugs.length) return counts
  const chunkSize = 80
  const week = isoWeekId()
  for (let i = 0; i < slugs.length; i += chunkSize) {
    const chunk = slugs.slice(i, i + chunkSize)
    const marks = chunk.map(() => '?').join(',')
    const { results } = await db
      .prepare(
        `SELECT slug, COUNT(*) AS n FROM votes WHERE week = ? AND slug IN (${marks}) GROUP BY slug`,
      )
      .bind(week, ...chunk)
      .all<{ slug: string; n: number }>()
    for (const row of results) counts.set(row.slug, Number(row.n) || 0)
  }
  return counts
}

/**
 * Resolve the listings a spotlight or a collection already named.
 *
 * `detail` follows slug, then the product host, and returns the first hit in
 * directory order — the article page's rule. `slug` is the map the index and
 * collection pages build: the last row in that directory order wins, and a
 * different host is not consulted.
 *
 * `shots` and `votes` are loaded only for the matched submission slugs.
 * Catalogue votes stay the seeded week count; a submission's count is this
 * week's votes, which is what `publicTool` puts on `votes_week`.
 */
export async function resolveDirectoryListings(
  db: Db,
  items: ListingLookup[],
  opts: { mode?: ListingLookupMode; shots?: boolean; votes?: boolean } = {},
): Promise<(Tool | null)[]> {
  const mode = opts.mode === 'detail' ? 'detail' : 'slug'
  const overrides = await loadOverrides(db).catch(() => EMPTY_OVERRIDES)
  const index = await publishedIndex(db)
  const known = new Set(index.map((row) => row.slug))
  const submitted = index.map((row) => localizeTool(indexCard(row), 'en'))
  const directory = detailDirectory('en', overrides, submitted)
  const hits = items.map((item) => {
    if (mode === 'detail') return findSpotlightListing(item.listingSlug, item.productUrl, directory)
    const slug = item.listingSlug.trim()
    if (!slug) return null
    for (let i = directory.length - 1; i >= 0; i -= 1) {
      if (directory[i]?.slug === slug) return directory[i]!
    }
    return null
  })

  const needed = [...new Set(
    hits.filter((hit): hit is NonNullable<typeof hit> => Boolean(hit && submissionSlug(hit, known))).map((hit) => hit.slug),
  )]
  const cards = new Map<string, WebsiteCardRow>()
  if (needed.length) {
    try {
      const rows = await listWebsiteCardsBySlug(db, needed, { shots: Boolean(opts.shots) })
      for (const row of rows) cards.set(row.slug, row)
    } catch (err) {
      console.error('[directory] resolve cards', err)
    }
  }
  const votes = opts.votes ? await weekVotesFor(db, needed).catch(() => new Map<string, number>()) : new Map<string, number>()

  return hits.map((hit) => {
    if (!hit) return null
    if (submissionSlug(hit, known)) {
      const row = cards.get(hit.slug)
      if (!row) return null
      return publicToolCard(row, votes.get(hit.slug) ?? 0)
    }
    const seed = tools.find((tool) => tool.slug === hit.slug)
    return seed ? listingCard(seed, Boolean(opts.shots)) : null
  })
}
