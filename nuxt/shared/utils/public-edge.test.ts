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
