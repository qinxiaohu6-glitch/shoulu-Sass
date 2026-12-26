import type { H3Event } from 'h3'
import { parse, ELEMENT_NODE, type ElementNode } from 'ultrahtml'
import { hmacSignHex, seal, unseal } from './crypto'
import { isPrivateHost } from './homepage-image'

export function badgeSnippet(key: string) { return `<a href="https://dirtool.com/" data-dirtool="${key}"><img src="https://dirtool.com/badge.svg" width="180" height="48" alt="Listed on DirTool"></a>` }

function publicPage(raw: unknown) {
  const url = new URL(String(raw ?? '').trim())
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port
    || !/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(url.hostname) || isPrivateHost(url.hostname)) throw Error('invalid page')
  url.hash = ''
  return url
}

export function badgeContext(product: unknown, installed: unknown) {
  const url = publicPage(product)
  const page = publicPage(installed)
  const host = (u: URL) => u.hostname.replace(/^www\./, '')
  const store = url.hostname === 'apps.apple.com' || url.hostname === 'play.google.com'
  if (!store && host(url) !== host(page)) throw Error('different site')
  if (host(page) === 'dirtool.com') throw Error('invalid installation site')
  return { product: url.href, page: page.href }
}

function badgeSecret(event: H3Event) {
  const secret = useRuntimeConfig(event).sessionSecret
  if (!secret) throw Error('verification unavailable')
  return secret
}

export async function embedKey(event: H3Event, sub: string, product: string) {
  return (await hmacSignHex(badgeSecret(event), JSON.stringify(['badge', sub, product]))).slice(0, 24)
}

export function containsBadge(html: string, key: string): boolean {
  const nodes = [...parse(html).children] as ElementNode[]
  while (nodes.length) {
    const node = nodes.pop()!
    if (node.type !== ELEMENT_NODE || ['script','style','template','noscript','textarea'].includes(node.name)) continue
    if (node.name === 'a' && node.attributes.href === 'https://dirtool.com/'
      && node.attributes['data-dirtool'] === key && node.children.some(child => child.type === ELEMENT_NODE
        && child.name === 'img' && child.attributes.src === 'https://dirtool.com/badge.svg')) return true
    for (const child of node.children) if (child.type === ELEMENT_NODE) nodes.push(child)
  }
  return false
}

export async function checkInstallation(page: string, key: string) {
  let target = publicPage(page)
  const signal = AbortSignal.timeout(5000)
  const retrieve = () => fetch(target.href, { redirect: 'manual', signal, headers: { accept: 'text/html' } })
  let response = await retrieve()
  for (let hop = 0; hop < 2 && [301,302,303,307,308].includes(response.status); hop++) {
    const location = response.headers.get('location')
    await response.body?.cancel()
    if (!location) throw Error('redirect unavailable')
    const next = publicPage(new URL(location,target).href)
    if (next.hostname.replace(/^www\./,'') !== target.hostname.replace(/^www\./,'')) throw Error('different installation site')
    target = next
    response = await retrieve()
  }
  const reader = response.body?.getReader()
  if (!reader) throw Error('page unavailable')
  const parts: Uint8Array[] = []
  let size = 0
  try {
    if ([404,410].includes(response.status)) return false
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('page unavailable')
    while (size < 262144) {
      const { done, value } = await reader.read()
      if (done) break
      const part = value.subarray(0, 262144 - size)
      size += part.length
      parts.push(part)
    }
    const decoder = new TextDecoder()
    const installed = containsBadge(parts.map(bytes => decoder.decode(bytes, { stream: true })).join('') + decoder.decode(), key)
    if (!installed && size === 262144) throw Error('incomplete page')
    return installed
  } finally { await reader.cancel().catch(() => {}) }
}

export function badgeProof(event: H3Event, sub: string, product: string, page: string) {
  return seal(badgeSecret(event), { purpose: 'badge', sub, product, page, exp: Date.now() + 15 * 60_000 })
}

export async function validBadgeProof(event: H3Event, token: unknown, sub: string, product: unknown) {
  if (typeof token !== 'string' || token.length > 4096) return false
  const proof = await unseal(badgeSecret(event), token)
  return proof?.purpose === 'badge' && proof.sub === sub && Number(proof.exp) > Date.now()
    && proof.product === publicPage(product).href
}
