import { isAdmin } from '../../../utils/admin'
import { useDb } from '../../../utils/db'
import { funnel } from '../../../utils/metrics'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'cache-control', 'no-store')
  if (!isAdmin(event)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  const range = getQuery(event).range
  return funnel(await useDb(event), range === '24h' ? 24 : range === '30d' ? 720 : 168)
})
