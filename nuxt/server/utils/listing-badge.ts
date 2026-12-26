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

function hidden(node: ElementNode) {
  const a = node.attributes
  return 'hidden' in a || a['aria-hidden'] === 'true' || /^(0|1)(px)?$/.test(a.width || '') || /^(0|1)(px)?$/.test(a.height || '')
    || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|(?:opacity|width|height)\s*:\s*0(?:px|%|\.0+)?\s*(?:!|;|$))/i.test(a.style || '')
    || /(?:^|\s)(?:hidden|invisible|sr-only|opacity-0|d-none)(?:\s|$)/.test(a.class || '')
}

export function containsBadge(html: string, key: string): boolean {
  if (!key || !html.includes(key) || !html.includes('dirtool.com/badge.svg')) return false
  const nodes = [...parse(html).children] as ElementNode[]
  while (nodes.length) {
    const node = nodes.pop()!
    if (node.type !== ELEMENT_NODE || ['script','style','template','noscript','textarea'].includes(node.name)) continue
    if (node.name === 'a' && node.attributes.href === 'https://dirtool.com/'
      && node.attributes['data-dirtool'] === key && node.children.some(child => child.type === ELEMENT_NODE
        && child.name === 'img' && child.attributes.src === 'https://dirtool.com/badge.svg' && !hidden(child))) {
      let ancestor = node
      while (!hidden(ancestor)) {
        if (ancestor.parent?.type !== ELEMENT_NODE) return true
        ancestor = ancestor.parent as ElementNode
      }
    }
    for (const child of node.children) if (child.type === ELEMENT_NODE) nodes.push(child)
  }
  return false
}

// A match can still require manual review, e.g. a badge on a redirected login page.
export async function inspectInstallation(page: string, key: string): Promise<boolean | 'review'> {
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
    const html = parts.map(bytes => decoder.decode(bytes, { stream: true })).join('') + decoder.decode()
    const installed = containsBadge(html, key)
    if (!installed && size === 262144) throw Error('incomplete page')
    if (installed) {
      const title = /<title\b[^>]*>([^<]{1,300})<\/title>/i.exec(html.slice(0, 32768))?.[1]?.trim()
      if (!title || target.protocol !== 'https:' || target.search || target.pathname !== new URL(page).pathname
        || response.status !== 200 || riskyListing.test(title)) return 'review'
    }
    return installed
  } finally { await reader.cancel().catch(() => {}) }
}

export const riskyListing = /(?:\b(?:nsfw|porn\w*|adult|sex|nude|nudify|undress|casino\w*|gambling|betting|slots|phishing|warez|cracked|counterfeit|escort|payday loans?|random video chat|chat with strangers|buy backlinks|guaranteed returns|just a moment|access denied|page not found)\b|博彩|赌博|赌场|成人视频|色情|裸聊|代充|刷单|套现|代开账号|破解软件|保本收益)/i

export async function checkInstallation(page: string, key: string) {
  return Boolean(await inspectInstallation(page, key))
}

export function badgeProof(event: H3Event, sub: string, product: string, page: string) {
  return seal(badgeSecret(event), { purpose: 'badge', sub, product, page, exp: Date.now() + 15 * 60_000 })
}

export async function verifiedBadgePage(event: H3Event, token: unknown, sub: string, product: unknown) {
  if (typeof token !== 'string' || token.length > 4096) return false
  const proof = await unseal(badgeSecret(event), token)
  return proof?.purpose === 'badge' && proof.sub === sub && Number(proof.exp) > Date.now()
    && proof.product === publicPage(product).href && badgeContext(product, proof.page).page
}
