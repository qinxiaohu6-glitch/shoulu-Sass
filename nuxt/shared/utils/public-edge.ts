import { canonicalHtmlPath } from './product-routes.ts'
import { retiredPath } from './retired.ts'

interface Limiter { limit(input: { key: string }): Promise<{ success: boolean }> }
interface VersionStore { prepare(sql: string): { first(): Promise<{ revision: number } | null> } }
interface Bindings { PAGE_LIMIT?: Limiter; SCRIPT_LIMIT?: Limiter; METRICS_LIMIT?: Limiter; DB?: VersionStore }
interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}
type EdgeRequest = Request & { cf?: { verifiedBotCategory?: string; botManagement?: { verifiedBot?: boolean } } }
const directory = /^\/(?:zh\/)?(?:products|categories|apps)(?:\/[a-z0-9_-]+)?$/
const reference = /^\/(?:zh\/)?(?:tools(?:\/(?:dr-checker|seo-check))?|privacy-policy|terms-of-service|faq|rules)$/
const live = /^\/(?:zh(?:\/|$))?(?:weekly|just-added)?$/
const scripted = /^(?:curl|wget|python-requests|python-httpx|go-http-client|httpie|libwww-perl|axios)\//i

// Never keep D1 promises alive across request contexts. If the revision cannot
// be read (including rolling deployments), use the original short TTL namespace.
const versions = new WeakMap<VersionStore, { until: number; value: string }>()
async function revision(db?: VersionStore) {
  if (!db) return ''
  const now = Date.now()
  const previous = versions.get(db)
  if (previous && previous.until > now) return previous.value
  try {
    const row = await db.prepare('SELECT revision FROM directory_revision WHERE id = 1').first()
    if (row && Number.isSafeInteger(row.revision)) {
      const value = String(row.revision)
      versions.set(db, { until: now + 20_000, value })
      return value
    }
  } catch { /* Roll back to a short cache, never reuse a potentially stale entry. */ }
  versions.set(db, { until: now + 10_000, value: '' })
  return ''
}

async function limited(binding: Limiter | undefined, ip: string | null) {
  if (!binding || !ip) return false
  try { return !(await binding.limit({ key: ip })).success }
  catch { return false }
}

function respond(res: Response, result: string, head: boolean) {
  const out = new Response(head ? null : res.body, res)
  out.headers.set('cache-control', 'private, no-store')
  out.headers.set('x-dirtool-cache', result)
  return out
}

function storable(res: Response) {
  const h = res.headers
  return res.status === 200 && /^text\/html\b/i.test(h.get('content-type') || '')
    && !h.has('set-cookie') && !h.has('content-range') && !h.has('location')
    && !/private|no-store|no-cache|max-age\s*=\s*0/i.test(h.get('cache-control') || '')
    && /^(accept-encoding)?$/i.test(h.get('vary') || '')
}

function slowDown(seconds: number) {
  return new Response('Please retry later.', {
    status: 429, headers: { 'retry-after': String(seconds), 'cache-control': 'no-store' },
  })
}

export async function serve(
  req: EdgeRequest, env: Bindings, ctx: { waitUntil(work: Promise<unknown>): void },
  cache: EdgeCache, build: string, render: (req: Request) => Promise<Response>,
): Promise<Response> {
  const url = new URL(req.url)
  const h = req.headers
  const ip = h.get('cf-connecting-ip')
  if (req.method === 'POST' && url.pathname === '/api/metrics') {
    if (await limited(env.METRICS_LIMIT, ip)) return new Response(null, { status: 204 })
    return render(req)
  }
  if (req.method === 'POST' && url.pathname === '/api/listing-badge'
    && await limited(env.SCRIPT_LIMIT, ip)) return slowDown(60)
  const head = req.method === 'HEAD'
  if ((!head && req.method !== 'GET') || url.origin !== 'https://dirtool.com') return render(req)

  const path = url.pathname
  const normalized = canonicalHtmlPath(path)
  // Keep the withdrawn upload in private storage without serving its old public URL.
  if (retiredPath(normalized) || path === '/api/storage/file/355ab079be2a4397a58bce8ddaf8fd20.webp') {
    return new Response(head ? null : 'Gone', { status: 410,
      headers: { 'cache-control': 'public, max-age=3600', 'x-robots-tag': 'noindex' } })
  }
  // The historical product aliases still need Nitro's lookup. These specific
  // moves have a known target and preserve the incoming query in one hop.
  if (normalized !== path && /^\/(?:zh\/)?tools\/seo-check$/.test(normalized)) {
    return Response.redirect(url.origin + normalized + url.search, 301)
  }

  const listing = directory.test(path)
  const fixed = reference.test(path)
  if ((!listing && !fixed && !live.test(path)) || path.endsWith('/submit') || h.has('authorization')) return render(req)
  const share = !url.search && !h.has('cookie') && !h.has('range') && !h.has('if-none-match')
    && !h.has('if-modified-since') && !h.has('x-forwarded-host') && !h.has('x-nuxt')
    && /text\/html|\*\/\*/i.test(h.get('accept') || '*/*')

  let key: Request | undefined
  let ttl = path === '/' || path === '/zh' ? 20 : 60
  if (share) {
    const version = listing ? await revision(env.DB) : ''
    if (version) ttl = 7200
    else if (fixed) ttl = 21600
    // Midnight changes weekly rankings, pin windows and booked ad availability.
    const day = new Date().toISOString().slice(0, 10)
    key = new Request(url.origin + path + '?__dirtool_cache=' + encodeURIComponent(build) + '.' + day + '.' + version)
    const hit = await cache.match(key).catch(() => undefined)
    if (hit) return respond(hit, 'HIT', head)
  }

  // Cache hits are free of throttling. Script bursts under the short 10s
  // threshold were still exhausting CPU over multiple minutes.
  if (!req.cf?.verifiedBotCategory && !req.cf?.botManagement?.verifiedBot) {
    if (scripted.test(h.get('user-agent') || '') && await limited(env.SCRIPT_LIMIT, ip)) return slowDown(60)
    if (await limited(env.PAGE_LIMIT, ip)) return slowDown(10)
  }
  if (!key || head) return render(req)
  const res = await render(new Request(url.origin + path, {
    headers: { accept: 'text/html', host: url.host, 'x-forwarded-proto': 'https' },
  }))
  if (!storable(res)) return res
  const copy = res.clone()
  const cached = new Response(copy.body, copy)
  cached.headers.set('cache-control', 'public, max-age=' + ttl)
  ctx.waitUntil(cache.put(key, cached).catch(() => undefined))
  return respond(res, 'MISS', false)
}
