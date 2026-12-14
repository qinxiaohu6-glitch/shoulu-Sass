/**
 * Who may appear on the weekly vote tally: currently public listings.
 *
 * Catalogue seeds with status `approved`, plus submissions the owner or a
 * payment has approved. Hidden and tombstoned slugs are out. This does not
 * decide which week a listing is shown in. The value is the go-live time
 * used as a tie-break, in milliseconds. Earlier wins. A submission row
 * replaces a catalogue seed for the same slug, because the submission is
 * the record that actually went live.
 */

import { listingLiveAtMs } from '~~/shared/utils/board-listing'
import { tools } from '~~/shared/utils/catalog'
import type { Db } from './db'
import { loadOverrides } from './overrides'

function tieBreakMs(source: Parameters<typeof listingLiveAtMs>[0]): number {
  return listingLiveAtMs(source) ?? Number.POSITIVE_INFINITY
}

export async function loadEligibleListedAt(db: Db): Promise<Map<string, number>> {
  const overrides = await loadOverrides(db).catch(() => ({ hidden: [] as string[] }))
  const hidden = new Set(overrides.hidden)
  const out = new Map<string, number>()

  for (const tool of tools) {
    if (tool.status !== 'approved') continue
    if (hidden.has(tool.slug)) continue
    out.set(tool.slug, tieBreakMs({ createdAt: tool.created_at }))
  }

  try {
    const { results } = await db
      .prepare(
        `SELECT slug, plan, paid_at, reviewed_at, created_at FROM submissions
         WHERE status = 'approved'`,
      )
      .all<{
        slug: string
        plan: string
        paid_at: number | null
        reviewed_at: number | null
        created_at: number
      }>()
    for (const row of results) {
      if (!row.slug || hidden.has(row.slug)) continue
      out.set(
        row.slug,
        tieBreakMs({
          plan: row.plan,
          paidAt: row.paid_at,
          reviewedAt: row.reviewed_at,
          createdAt: row.created_at,
        }),
      )
    }
  } catch (err) {
    console.error('[board] public listings', err)
  }

  return out
}
