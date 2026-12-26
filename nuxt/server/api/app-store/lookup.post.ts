import { listedPath } from '../../utils/submissions'
import { useDb } from '../../utils/db'
import { lookupAppStore } from '../../utils/app-store.ts'
import { AppStoreError, parseAppStoreUrl } from '../../../shared/utils/store-link.ts'
import { clientIp } from '../../utils/http'

// Cache only successful, public metadata, never a request promise or a failure.
const storeResults = new Map<string, { expires: number; app: Awaited<ReturnType<typeof lookupAppStore>> }>()
const WINDOW_MS = 10 * 60_000
const PER_WINDOW = 10
const lookupHits = new Map<string, number[]>()

function allowLookup(ip: string): boolean {
  const now = Date.now()
  const recent = (lookupHits.get(ip) ?? []).filter((at) => now - at < WINDOW_MS)
  if (recent.length >= PER_WINDOW) {
    lookupHits.set(ip, recent)
    return false
  }
  recent.push(now)
  lookupHits.set(ip, recent)
  if (lookupHits.size > 2000) {
    for (const [key, stamps] of lookupHits) {
      if (!stamps.length || now - stamps[stamps.length - 1]! > WINDOW_MS * 10) lookupHits.delete(key)
    }
  }
  return true
}

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  if (!allowLookup(clientIp(event))) {
    setResponseStatus(event, 429)
    return { ok: false, code: 'rate_limited' }
  }
  const body = await readBody(event).catch(() => null) as Record<string, unknown> | null
  try {
    const parsed = parseAppStoreUrl(body?.url, body?.platform)
    const existing = await listedPath(await useDb(event), parsed.storeUrl, parsed)
    if (existing) return { ok: false, existing }
    const key = [parsed.platform, parsed.storeUrl].join(':')
    const cached = storeResults.get(key)
    if (cached && cached.expires > Date.now()) return { ok: true, app: cached.app }
    const info = await lookupAppStore(parsed.storeUrl, parsed.platform)
    if (storeResults.size >= 64) storeResults.delete(storeResults.keys().next().value!)
    storeResults.set(key, { expires: Date.now() + 10 * 60_000, app: info })
    return { ok: true, app: info }
  } catch (error) {
    const err = error instanceof AppStoreError ? error : new AppStoreError('metadata_unavailable', 502)
    setResponseStatus(event, err.statusCode)
    return { ok: false, code: err.code }
  }
})
