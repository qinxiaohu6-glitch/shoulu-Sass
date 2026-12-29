import { hourBucket, isBotUserAgent, isCountablePath, isPrefetch } from '../../shared/utils/traffic.ts'
import { allowedMetric } from '../../shared/utils/metrics.ts'
import { useDb } from '../utils/db'
import { clientIp, hashIp } from '../utils/http'
import { addPageView } from '../utils/traffic'
import { countMetric } from '../utils/metrics'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseStatus(event, 204)
  const ua = getRequestHeader(event, 'user-agent') ?? ''
  const origin = getRequestHeader(event, 'origin')
  const length = Number(getRequestHeader(event, 'content-length'))
  // Nitro may rebuild an internal HTTP URL behind a Worker. Check the
  // original edge URL, keeping the normal h3 fallback for the Node server.
  const expectedOrigin = event.context.cloudflare?.url?.origin ?? getRequestURL(event).origin
  if (origin !== expectedOrigin || !origin
    || getRequestHeader(event, 'x-dirtool-metric') !== '1'
    || !getRequestHeader(event, 'content-type')?.startsWith('application/json')
    || !(length > 0 && length <= 768)
    || isBotUserAgent(ua) || isPrefetch(getRequestHeader(event, 'sec-purpose') || getRequestHeader(event, 'purpose'))) return
  const body = await readBody(event).catch(() => null)
  if (!body || typeof body.kind !== 'string' || typeof body.segment !== 'string') return
  const { kind, segment } = body
  if (kind === 'view' ? !isCountablePath(segment) : kind !== 'submit_flow' && !allowedMetric(kind, segment)) return

  const db = await useDb(event)
  const now = new Date()
  if (kind === 'view') {
    const vid = await hashIp(`${hourBucket(now).slice(0, 10)}|${clientIp(event)}|${ua}`, event)
    await addPageView(db, now, vid)
  } else {
    await countMetric(db, kind, segment, now)
  }
})
