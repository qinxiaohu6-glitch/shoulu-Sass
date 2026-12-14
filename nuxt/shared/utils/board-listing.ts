/**
 * Which week a public listing belongs to, and who may sit in front of whom.
 *
 * The board week is the UTC ISO week the listing went live, not the week it
 * was submitted. Weeks still open Monday 00:00 UTC, the same clock the
 * homepage label and /weekly use.
 *
 * A paid plan goes live when payment succeeds. `confirmPayment` writes
 * `paid_at` at that moment and publishes the row; an admin click is not
 * required. A later admin review overwrites `reviewed_at` but leaves
 * `paid_at` alone, so `paid_at` is the stable go-live time.
 *
 * A listing the owner approves by hand goes live at `reviewed_at`. Catalogue
 * seeds and older rows added by hand often have neither stamp. They keep
 * `created_at`, so a missing approval time does not drop them off the board.
 *
 * On every ranked board, a listing that has been paid stays ahead of every
 * listing the owner approved by hand. Votes still order rows inside each
 * group. A highlight (boost, featured, pro, billboard badge) only breaks
 * ties inside that group, so a badge on a manual approval cannot jump it
 * over a paid listing.
 */

import { isoWeekId } from './iso-week.ts'
import { isPaidSubmissionPlan } from './listing-policy.ts'

/** Unix seconds, unix milliseconds, `YYYY-MM-DD` (UTC midnight) or an ISO instant. */
export function parseListingTimeMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value
  }
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw)
  return Number.isFinite(ms) ? ms : null
}

export type ListingLiveSource = {
  plan?: string | null
  paidAt?: unknown
  reviewedAt?: unknown
  createdAt?: unknown
}

/**
 * Milliseconds when the listing joined the public board, or null when no
 * timestamp can be read. Callers that still have `created_at` pass it as
 * `createdAt` so the row stays on a week.
 */
export function listingLiveAtMs(source: ListingLiveSource): number | null {
  const paidAt = parseListingTimeMs(source.paidAt)
  if (paidAt != null && isPaidSubmissionPlan(String(source.plan || ''))) return paidAt
  const reviewedAt = parseListingTimeMs(source.reviewedAt)
  if (reviewedAt != null) return reviewedAt
  return parseListingTimeMs(source.createdAt)
}

/**
 * UTC ISO week for a public listing.
 *
 * `live_at` is the go-live instant written for submissions. Catalogue rows
 * omit it and fall back to `created_at`. An unreadable row returns `''` and
 * the board skips it, the same as a listing that already had no date.
 */
export function listingBoardWeekId(tool: { live_at?: string | null; created_at?: string | null }): string {
  const ms = parseListingTimeMs(tool.live_at) ?? parseListingTimeMs(tool.created_at)
  if (ms == null) return ''
  return isoWeekId(new Date(ms))
}

export type WeeklyPlacement = {
  slug: string
  /** Money has been paid. This listing keeps its place ahead of manual approvals. */
  paid: boolean
  /** Badge inside the same paid or unpaid group. It cannot cross that line. */
  highlighted?: boolean
  votes: number
  /** Earlier vote-rank, when the row already has one. Missing sorts last. */
  priorRank?: number
  /** Stable input order for rows that are still tied. */
  order?: number
}

/**
 * Paid listings first, as a block. A manually approved listing sorts only
 * after every paid listing. Inside a block: highlighted, then more votes,
 * then the previous rank, then input order, then slug.
 */
export function compareWeeklyPlacement(a: WeeklyPlacement, b: WeeklyPlacement): number {
  if (a.paid !== b.paid) return a.paid ? -1 : 1
  const aHi = a.highlighted ? 1 : 0
  const bHi = b.highlighted ? 1 : 0
  if (aHi !== bHi) return bHi - aHi
  if (a.votes !== b.votes) return b.votes - a.votes
  const aRank = a.priorRank ?? Number.POSITIVE_INFINITY
  const bRank = b.priorRank ?? Number.POSITIVE_INFINITY
  if (aRank !== bRank) return aRank - bRank
  const aOrder = a.order ?? Number.POSITIVE_INFINITY
  const bOrder = b.order ?? Number.POSITIVE_INFINITY
  if (aOrder !== bOrder) return aOrder - bOrder
  if (a.slug < b.slug) return -1
  if (a.slug > b.slug) return 1
  return 0
}

export function sortWeeklyPlacement<T>(
  rows: readonly T[],
  toPlacement: (row: T, index: number) => WeeklyPlacement,
): T[] {
  return rows
    .map((row, index) => ({ row, key: toPlacement(row, index) }))
    .sort((a, b) => compareWeeklyPlacement(a.key, b.key))
    .map((item) => item.row)
}
