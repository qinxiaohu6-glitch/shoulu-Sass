/**
 * GET /api/overrides — the operator's pin/hide switches, as the pages need them.
 *
 * The directory endpoints already exclude hidden records and return 410 on
 * direct access. Only send ordering data for visible products to the browser.
 *
 * Failure returns an empty state rather than an error: without it the pages
 * render the catalogue exactly as built, which is the safe direction (a pin
 * that fails to load shows nothing extra; a hide that fails to load shows the
 * page rather than 410ing it).
 */

import { useDb } from '../utils/db'
import { EMPTY_OVERRIDES, listOverrides, toState } from '../utils/overrides'

export default defineEventHandler(async (event) => {
  try {
    const db = await useDb(event)
    setResponseHeader(event, 'cache-control', 'no-store')
    const rows = await listOverrides(db)
    return { ok: true, ...toState(rows.filter(row => !row.hidden && !row.removed)) }
  } catch (err) {
    console.error('[overrides]', err)
    return { ok: false, ...EMPTY_OVERRIDES }
  }
})
