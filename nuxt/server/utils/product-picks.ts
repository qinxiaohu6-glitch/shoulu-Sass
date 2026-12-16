import type { Tool } from '../../shared/types/catalog'
import { subjectWords, sharedSubjects } from '../../shared/utils/product-similarity'
import { tools, isoWeekId } from '../../shared/utils/catalog'
import { isoWeekStart } from '../../shared/utils/iso-week'
import { listingBoardWeekId, listingLiveAtMs, sortWeeklyPlacement } from '../../shared/utils/board-listing'
import { compareListingOrder, listingRank, listingWeight, pinWindowActive } from '../../shared/utils/listing-order'
import { rankOpenWeek } from '../../shared/utils/weekly-board'
import { readWeekVotes } from './archive'
import type { Db } from './db'
import { loadOverrides } from './overrides'
import { categoryOf, isPaidPlan, publicTool, type PublicToolRow } from './submissions'

type IndexRow = Pick<PublicToolRow, 'slug' | 'short' | 'tags' | 'category' | 'plan' | 'paid_at' | 'reviewed_at' | 'created_at'>
type Candidate = Pick<Tool, 'slug' | 'tags' | 'category' | 'is_paid' | 'is_featured'> & {
  words: string[]
  listed: number
  seed?: Tool
}

// Only public ordering fields, never whole submissions, sessions or pending promises.
// Always recheck visibility when retrieving the selected cards.
const indexes = new WeakMap<object, { expires: number; rows: Candidate[] }>()
function readTags(value: string): string[] {
  try {
    const tags = JSON.parse(value)
    return Array.isArray(tags) ? tags.filter(t => typeof t === 'string') : []
  } catch { return [] }
}

async function websiteIndex(db: Db): Promise<Candidate[]> {
  const cached = db.cacheScope && indexes.get(db.cacheScope)
  if (cached && cached.expires > Date.now()) return cached.rows
  const { results } = await db.prepare(
    `SELECT slug, category, short, tags, plan, paid_at, reviewed_at, created_at FROM submissions
     WHERE status = 'approved' AND listing_type = 'website' ORDER BY created_at DESC LIMIT 500`,
  ).all<IndexRow>()
  const rows = results.map(row => ({
    slug: row.slug,
    category: categoryOf(row.category),
    tags: readTags(row.tags),
    words: subjectWords(row.short),
    is_paid: isPaidPlan(row.plan) && Boolean(row.paid_at),
    is_featured: false,
    listed: listingLiveAtMs({ plan: row.plan, paidAt: row.paid_at, reviewedAt: row.reviewed_at, createdAt: row.created_at }) ?? Infinity,
  }))
  if (db.cacheScope) indexes.set(db.cacheScope, { rows, expires: Date.now() + 30_000 })
  return rows
}

const seeds: Candidate[] = tools.map(seed => ({
  slug: seed.slug, tags: seed.tags, words: subjectWords(seed.short_en), category: seed.category, is_paid: seed.is_paid, is_featured: seed.is_featured,
  listed: listingLiveAtMs({ createdAt: seed.created_at }) ?? Infinity, seed,
}))

/** One small projection for category cards, fellow launches and weekly picks. */
export async function productPicks(db: Db, current: Tool) {
  const [rows, overrides, votes] = await Promise.all([
    websiteIndex(db), loadOverrides(db), readWeekVotes(db, isoWeekId()),
  ])
  const hidden = new Set(overrides.hidden)
  const today = new Date().toISOString().slice(0, 10)
  const candidates = [...seeds, ...rows].filter(row => row.slug !== current.slug && !hidden.has(row.slug))
  const tags = current.tags.map(t => t.toLowerCase())
  const words = subjectWords(current.short_en + ' ' + current.name_en)
  const related = candidates.filter(row => row.category === current.category)
    .map((row, index) => ({
      row, index, shared: sharedSubjects(words, tags, row.words, row.tags),
      rank: listingRank(row.is_paid, row.is_featured, pinWindowActive(overrides.pinned[row.slug], today)),
      weight: listingWeight(overrides, row.slug),
    }))
    .sort((a, b) => b.shared - a.shared || compareListingOrder(a.rank, b.rank, a.weight, b.weight, a.index, b.index))
    .slice(0, 4).map(item => item.row)
  const bySlug = new Map(candidates.map(row => [row.slug, row]))
  const eligible = new Map(candidates.filter(row => !row.seed || row.seed.status === 'approved')
    .map(row => [row.slug, row.listed]))
  const ranked = rankOpenWeek(votes, eligible)
  const popular = sortWeeklyPlacement(ranked, (row, index) => ({
    ...row, paid: Boolean(bySlug.get(row.slug)?.is_paid), priorRank: index,
  })).slice(0, 5).map(row => bySlug.get(row.slug)!)
  const start = isoWeekStart(listingBoardWeekId(current))?.getTime()
  // Preserve the full weekly API ranking, and reuse spare capacity in the 11-card query.
  const used = new Set([...related, ...popular].map(row => row.slug))
  const sameWeek = start == null ? [] : candidates.filter(row =>
    !used.has(row.slug) && row.listed >= start && row.listed < start + 7 * 86400000
    && (!row.seed || row.seed.status === 'approved'),
  ).slice(0, Math.min(3, 11 - used.size))
  const slugs = [...new Set([...related, ...sameWeek, ...popular].filter(row => !row.seed).map(row => row.slug))]
  const cards = new Map<string, Tool>()
  if (slugs.length) {
    const marks = slugs.map(() => '?').join(',')
    const { results } = await db.prepare(
      `SELECT slug, name, short, url, logo, category, tags, plan, paid_at, created_at, reviewed_at, maker, status, listing_type
       FROM submissions WHERE slug IN (${marks}) AND status = 'approved' AND listing_type = 'website'`,
    ).bind(...slugs).all<PublicToolRow>()
    for (const row of results) cards.set(row.slug, publicTool(row))
  }
  function project(items: Candidate[]) {
    return items.flatMap(({ slug, seed }) => {
      const card = seed ?? cards.get(slug)
      if (!card) return []
      const { detail_en: _en, detail_zh: _zh, app_stores: _stores, ...rest } = card
      return [{ ...rest, long_en: '', long_zh: '', shots: [] }]
    })
  }
  return { related: project(related), sameWeek: project(sameWeek), popular: project(popular) }
}
