import test from 'node:test'
import assert from 'node:assert/strict'
import { serve } from './public-edge.ts'

function fixture() {
  const entries = new Map<string, Response>()
  const requests: Request[] = []
  const cache = {
    async match(key: Request) { return entries.get(key.url)?.clone() },
    async put(key: Request, res: Response) { entries.set(key.url, res) },
  }
  const ctx = { waitUntil(p: Promise<unknown>) { void p } }
  let blocked = false
  const limiter = { async limit() { return { success: !blocked } } }
  const run = (path: string, init: RequestInit = {}, response?: Response, build = '1', verified = false) =>
    serve(Object.assign(new Request('https://dirtool.com' + path, {
      ...init, headers: { 'cf-connecting-ip': '192.0.2.1', ...init.headers },
    }), { cf: { verifiedBotCategory: verified ? 'Search Engine Crawler' : '' } }),
    { PAGE_LIMIT: limiter, METRICS_LIMIT: limiter }, ctx, cache, build, async req => {
      requests.push(req)
      return response ?? new Response('ok', { headers: { 'content-type': 'text/html' } })
    })
  return { run, requests, entries, block() { blocked = true } }
}

test('public HTML is anonymous, isolated by deployment and locale, and hits skip SSR', async () => {
  const { run, requests, entries } = fixture()
  const path = '/products/unionuser'
  assert.equal((await run(path, { headers: { 'x-special': 'test' } })).headers.get('x-dirtool-cache'), 'MISS')
  assert.equal(requests[0]!.headers.has('x-special'), false)
  assert.equal((await run(path)).headers.get('x-dirtool-cache'), 'HIT')
  assert.equal(requests.length, 1)
  await run('/zh' + path)
  await run(path, {}, undefined, '2')
  assert.equal(entries.size, 3)
  const privateHeaders: Record<string, string>[] = [{ cookie: 'a=b' }, { authorization: 'Bearer test' }, { accept: 'application/json' }]
  for (const headers of privateHeaders) {
    assert.equal((await run(path, { headers })).headers.has('x-dirtool-cache'), false)
  }
  for (const url of ['/submit', '/apps/submit', '/admin', '/payment/success', '/?sort=old', '/api/tools', '/settings', '/zh/book-ad']) {
    assert.equal((await run(url)).headers.has('x-dirtool-cache'), false)
  }
})

test('never store errors, redirects, personalized or non-HTML responses', async () => {
  const { run, entries } = fixture()
  for (const status of [301, 404, 500, 502, 503]) {
    await run('/', {}, new Response('', { status, headers: { 'content-type': 'text/html' } }))
  }
  for (const [name, value] of Object.entries({ 'set-cookie': 'a=b', 'cache-control': 'private', vary: 'Cookie', 'content-type': 'application/json' })) {
    await run('/', {}, new Response('', { headers: { 'content-type': 'text/html', [name]: value } }))
  }
  assert.equal(entries.size, 0)
})

test('limit expensive misses, exempt cache hits, verified crawlers and business requests', async () => {
  const { run, block } = fixture()
  await run('/')
  block()
  assert.equal((await run('/')).status, 200)
  assert.equal((await run('/categories/ai', { headers: { 'user-agent': 'Googlebot' } })).status, 429)
  assert.equal((await run('/zh/products/x', {}, undefined, '1', true)).status, 200)
  assert.equal((await run('/api/payments/checkout', { method: 'POST' })).status, 200)
  assert.equal((await run('/api/metrics', { method: 'POST' })).status, 204)
})

test('metrics skip scripted and internal routes including localized ones', async () => {
  const { isBotUserAgent, isCountablePath } = await import('./traffic.ts')
  assert.equal(isBotUserAgent('curl/8.7.1'), true)
  assert.equal(isBotUserAgent('python-requests/2.31'), true)
  for (const path of ['/zh/admin', '/zh/settings/profile', '/zh/payment/success', '/auth-callback', '/sign-in']) {
    assert.equal(isCountablePath(path), false)
  }
  assert.equal(isCountablePath('/zh/products/unionuser'), true)
})

test('article and SEO moves preserve queries, removed sections never run SSR', async () => {
  const { run, requests, entries } = fixture()
  for (const path of ['/alternatives', '/zh/alternatives/peerlist', '/spotlights/submit', '/sitemap-alternatives.xml', '/zh/guest-post']) {
    assert.equal((await run(path)).status, 410)
  }
  for (const [from, to] of [
    ['/spotlights/peachchat', '/products/peachchat'],
    ['/zh/seo-check?url=example.com', '/zh/tools/seo-check?url=example.com'],
  ] as const) {
    const result = await run(from)
    assert.equal(result.status, 301)
    assert.equal(result.headers.get('location'), 'https://dirtool.com' + to)
  }
  assert.equal(requests.length, 0)
  assert.equal(entries.size, 0)
})

test('stable public listings survive repeat crawls and a new revision immediately selects new content', async () => {
  const entries = new Map<string, Response>()
  const cache = {
    async match(key: Request) { return entries.get(key.url)?.clone() },
    async put(key: Request, res: Response) { entries.set(key.url, res) },
  }
  const ttl = () => Array.from(entries.values(), res => res.headers.get('cache-control'))
  const db = (revision: number) => ({ prepare: () => ({ async first() { return { revision } } }) })
  const ctx = { waitUntil(work: Promise<unknown>) { void work } }
  const render = async () => new Response('public', { headers: { 'content-type': 'text/html' } })
  const req = new Request('https://dirtool.com/products/unionuser')
  const run = (DB?: ReturnType<typeof db>) => serve(req, { DB }, ctx, cache, 'release', render)
  assert.equal((await run(db(0))).headers.get('x-dirtool-cache'), 'MISS')
  assert.equal((await run(db(0))).headers.get('x-dirtool-cache'), 'HIT')
  assert.equal((await run(db(1))).headers.get('x-dirtool-cache'), 'MISS')
  assert.equal((await run()).headers.get('x-dirtool-cache'), 'MISS')
  assert.deepEqual(ttl(), ['public, max-age=7200', 'public, max-age=7200', 'public, max-age=60'])
})

test('script bursts cost no SSR after the budget, a cache hit or verified crawler remains available', async () => {
  const { run } = fixture()
  await run('/tools/seo-check')
  const head = await run('/tools/seo-check', { method: 'HEAD' })
  assert.equal(head.headers.get('x-dirtool-cache'), 'HIT')
  assert.equal(await head.text(), '')
  let renders = 0
  const req = new Request('https://dirtool.com/categories', { headers: { 'cf-connecting-ip': '192.0.2.2', 'user-agent': 'curl/8.0' } })
  const main = () => serve(req, { SCRIPT_LIMIT: { async limit() { return { success: false } } } },
    { waitUntil() {} }, { async match() { return undefined }, async put() {} }, 'test',
    async () => { renders++; return new Response('OK') })
  assert.equal((await main()).status, 429)
  assert.equal(renders, 0)
  Object.assign(req, { cf: { verifiedBotCategory: 'Search Engine Crawler' } })
  assert.equal((await main()).status, 200)
})
