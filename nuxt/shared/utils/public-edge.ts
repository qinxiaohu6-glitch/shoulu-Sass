interface Limiter { limit(input: { key: string }): Promise<{ success: boolean }> }
interface Bindings { PAGE_LIMIT?: Limiter; METRICS_LIMIT?: Limiter }
interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}
type EdgeRequest = Request & { cf?: { verifiedBotCategory?: string; botManagement?: { verifiedBot?: boolean } } }
const publicPage = /^\/(?:zh(?:\/|$))?(?:(?:products|categories|alternatives|spotlights|tags|collections|blog|weekly|apps|tools)(?:\/[a-z0-9-]+)?|just-added|faq|leaderboard)?$/

async function limited(binding: Limiter | undefined, ip: string | null) {
  if (!binding || !ip) return false
  try { return !(await binding.limit({ key: ip })).success }
  catch { return false } // a limiter outage must not take the directory offline
}

function respond(res: Response, result: string) {
  const out = new Response(res.body, res)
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
  if ((req.method !== 'GET' && req.method !== 'HEAD') || url.origin !== 'https://dirtool.com'
    || !publicPage.test(url.pathname) || url.pathname.endsWith('/submit')
    || h.has('authorization')) return render(req)

  // Only canonical, anonymous HTML can share a representation. Render it
  // with a new request so client-supplied headers cannot poison other visits.
  const share = req.method === 'GET' && !url.search && !h.has('cookie') && !h.has('range')
    && !h.has('if-none-match') && !h.has('if-modified-since') && !h.has('x-forwarded-host')
    && !h.has('x-nuxt') && /text\/html|\*\/\*/i.test(h.get('accept') || '*/*')
  const key = share ? new Request(url.origin + url.pathname + '?__dirtool_cache=' + encodeURIComponent(build)) : null
  if (key) {
    const hit = await cache.match(key).catch(() => undefined)
    if (hit) return respond(hit, 'HIT')
  }

  // Verified crawlers come from edge metadata, never a user-agent string.
  if (!req.cf?.verifiedBotCategory && !req.cf?.botManagement?.verifiedBot && await limited(env.PAGE_LIMIT, ip)) {
    return new Response('Please try again in 10 seconds.', {
      status: 429, headers: { 'retry-after': '10', 'cache-control': 'no-store' },
    })
  }
  if (!key) return render(req)
  const res = await render(new Request(url.origin + url.pathname, {
    headers: { accept: 'text/html', host: url.host, 'x-forwarded-proto': 'https' },
  }))
  if (!storable(res)) return res
  const copy = res.clone()
  const cached = new Response(copy.body, copy)
  cached.headers.set('cache-control', /^\/(zh)?$/.test(url.pathname) ? 'public, max-age=20' : 'public, max-age=60')
  ctx.waitUntil(cache.put(key, cached).catch(() => undefined))
  return respond(res, 'MISS')
}
