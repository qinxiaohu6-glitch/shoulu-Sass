/**
 * The few listings a detail page actually renders.
 *
 * Related is the directory order (paid, then featured or pinned, then the
 * previous sequence) limited to one category. Popular is the open week's
 * board, skipping anything that is not in that same directory. Both drop the
 * listing being viewed. The product page used to compute this from every
 * published submission; these functions are that computation, so a narrow
 * query can be checked against it.
 */

import type { LocalizedTool, Tool } from '../types/catalog.ts'
import { mergeDirectory, orderedTools, type OverrideView } from './catalog.ts'

export const RELATED_LIMIT = 6
export const POPULAR_LIMIT = 5

export function detailDirectory(
  locale: 'en' | 'zh',
  overrides: OverrideView,
  submitted: LocalizedTool[],
  today?: string,
): LocalizedTool[] {
  return mergeDirectory(
    orderedTools(locale, overrides, today),
    submitted,
    overrides,
    today,
  )
}

export function relatedListings(
  directory: readonly LocalizedTool[],
  currentSlug: string,
  category: string,
  limit = RELATED_LIMIT,
): LocalizedTool[] {
  return directory
    .filter((entry) => entry.slug !== currentSlug && entry.category === category)
    .slice(0, limit)
}

export function popularPicks(
  directory: readonly LocalizedTool[],
  ranking: readonly { slug: string; votes: number }[],
  currentSlug: string,
  limit = POPULAR_LIMIT,
): LocalizedTool[] {
  const bySlug = new Map(directory.map((entry) => [entry.slug, entry]))
  return ranking
    .filter((row) => row.votes > 0)
    .map((row) => bySlug.get(row.slug))
    .filter((entry): entry is LocalizedTool => Boolean(entry))
    .filter((entry) => entry.slug !== currentSlug)
    .slice(0, limit)
}

/**
 * What a related card, a popular row, or a spotlight/collection lookup renders.
 *
 * Long copy and editorial sections are dropped. Screenshots stay only when
 * the caller is about to paint a cover; the product rail does not.
 */
export function listingCard(tool: Tool, keepShots = false): Tool {
  return {
    slug: tool.slug,
    name_en: tool.name_en,
    name_zh: tool.name_zh,
    short_en: tool.short_en,
    short_zh: tool.short_zh,
    long_en: '',
    long_zh: '',
    url: tool.url,
    logo: tool.logo,
    category: tool.category,
    tags: tool.tags,
    status: tool.status,
    is_featured: tool.is_featured,
    is_paid: tool.is_paid,
    featured_until: tool.featured_until,
    votes_total: tool.votes_total,
    votes_week: tool.votes_week,
    created_at: tool.created_at,
    maker: tool.maker,
    shots: keepShots ? (tool.shots ?? []).slice(0, 8) : [],
    ...(tool.listing_type ? { listing_type: tool.listing_type } : {}),
    ...(tool.plan ? { plan: tool.plan } : {}),
  }
}

/** Fields a visitor can see on a related card or a popular row. */
export function visiblePick(tool: LocalizedTool) {
  return {
    slug: tool.slug,
    name: tool.name,
    short: tool.short,
    logo: tool.logo,
    category: tool.category,
    is_featured: tool.is_featured,
    is_paid: tool.is_paid,
    listing_type: tool.listing_type ?? 'website',
  }
}
