/**
 * GET /api/admin/submissions?status=pending
 *
 * The review queue. This payload is deliberately richer than the public one —
 * it carries the submitter's address so a rejection can be explained to them —
 * which is why the whole endpoint answers 404 to anyone without the token.
 */

import { isAdmin } from '../../utils/admin'
import { useDb } from '../../utils/db'
import { adminRecord, submissionQueuePage, submissionStats } from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  if (!isAdmin(event)) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  const query = getQuery(event)
  const status = String(query.status ?? '').trim() || null
  const page = Math.max(1, Math.trunc(Number(query.page)) || 1)
  const size = Math.max(1, Math.min(200, Math.trunc(Number(query.pageSize)) || 200))
  const search = String(query.search ?? '').trim().slice(0, 512)
  const db = await useDb(event)
  const [queue, stats] = await Promise.all([submissionQueuePage(db, status, search, page, size), submissionStats(db)])
  return { ok: true, ...queue, items: queue.items.map(adminRecord), stats }
})
