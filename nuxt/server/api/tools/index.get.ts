/** Listing cards combine published submissions and editor-only products.
 * The default API keeps its submission-only response for existing consumers.
 */
import { standaloneDirectoryCards } from '../../utils/directory'
import { useDb } from '../../utils/db'
import { loadOverrides } from '../../utils/overrides'
import { listPublishedTools } from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  try {
    const db = await useDb(event)
    const cards = getQuery(event).view === 'cards'
    const [tools, overrides, editorial] = await Promise.all([
      listPublishedTools(db, 500, 'website', cards),
      loadOverrides(db),
      cards ? standaloneDirectoryCards(db) : [],
    ])
    if (editorial.length) {
      tools.push(...editorial)
      tools.sort((a, b) => b.created_at.localeCompare(a.created_at))
    }
    // A pulled listing is still a row — it is the page that is gone. Dropping it
    // here keeps it out of every merged list without each page re-filtering.
    const hidden = new Set(overrides.hidden)
    // A listing can be approved at any moment, so a cached copy is only ever
    // stale. The payload is small and the pages are server-rendered.
    setResponseHeader(event, 'cache-control', 'no-store')
    return { ok: true, tools: tools.filter((tool) => !hidden.has(tool.slug)) }
  } catch (err) {
    console.error('[tools] submissions unavailable', err)
    setResponseStatus(event, 503)
    return { ok: false, tools: [] }
  }
})
