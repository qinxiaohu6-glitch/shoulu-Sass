/**
 * POST /api/directory/resolve — cards for listings the caller already named.
 *
 * Spotlight articles and collection memberships store slugs (and, for an
 * article, a product URL). The pages used to merge the entire submissions
 * list to turn those into logos and names. This returns only the matches.
 *
 * `mode: "detail"` is slug, then host, first hit in directory order.
 * `mode: "slug"` keeps the last row in that directory order and ignores host.
 */

import { resolveDirectoryListings, type ListingLookup } from '../../utils/directory-picks'
import { useDb } from '../../utils/db'

const MAX_ITEMS = 500

function cleanItems(body: unknown): ListingLookup[] {
  if (!body || typeof body !== 'object') return []
  const raw = (body as { items?: unknown }).items
  if (!Array.isArray(raw)) return []
  return raw.slice(0, MAX_ITEMS).map((item) => {
    const row = item && typeof item === 'object' ? (item as { listingSlug?: unknown; productUrl?: unknown }) : {}
    return {
      listingSlug: String(row.listingSlug ?? '').slice(0, 80),
      productUrl: String(row.productUrl ?? '').slice(0, 500),
    }
  })
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const items = cleanItems(body)
  const mode = body && typeof body === 'object' && (body as { mode?: unknown }).mode === 'detail' ? 'detail' : 'slug'
  const shots = Boolean(body && typeof body === 'object' && (body as { shots?: unknown }).shots)
  const votes = Boolean(body && typeof body === 'object' && (body as { votes?: unknown }).votes)

  try {
    const db = await useDb(event)
    const listings = await resolveDirectoryListings(db, items, { mode, shots, votes })
    setResponseHeader(event, 'cache-control', 'no-store')
    return { ok: true, listings }
  } catch (err) {
    console.error('[directory] resolve', err)
    setResponseStatus(event, 503)
    return { ok: false, listings: items.map(() => null) }
  }
})
