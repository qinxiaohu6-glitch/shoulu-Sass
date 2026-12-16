import { canonicalHtmlPath, localizedPublicPath } from './product-routes.ts'

export const sitemapNames = ['core', 'products', 'categories', 'alternatives'] as const
export type MapName = typeof sitemapNames[number]
export const sections = ['/', '/products', '/apps', '/categories', '/alternatives', '/weekly',
  '/just-added', '/tools', '/tools/dr-checker', '/seo-check', '/pricing', '/submit', '/apps/submit',
  '/spotlights', '/spotlights/guidelines', '/spotlights/badge', '/sponsor',
  '/rules', '/faq', '/privacy-policy', '/terms-of-service']

export function sitemapEntry(path: string, indexable: boolean, canonical: string) {
  return indexable && path === canonical && /^\/(?:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)?$/.test(path)
    && canonicalHtmlPath(path) === path && localizedPublicPath(path) === path
    && !/^\/(?:zh\/)?(?:api|admin|auth|settings|sign-in|sign-up|book-ad|payment|stats|tags|makers|collections)(?:\/|$)/.test(path)
}

// A descriptive paragraph or a shorter introduction backed by concrete facts.
// Exclude template material, navigation, pricing CTAs and recommendation cards.
export function substantive(short: string, long: string, features = 0) {
  const body = [short, long === short ? '' : long].join(' ').trim()
  return body.split(/\s+/).length >= 55 || /[\u4e00-\u9fff]{2}/.test(body) && body.length >= 110 ||
    (body.length >= 48 && features >= 3)
}

export function publicOffer(label = '', url = '') {
  const text = label.trim()
  const free = text.startsWith('免费版（') || !/trial|signup|first (?:month|week|day)|credit(?:s)? only/i.test(text.split('·')[0]!) && /^(?:free(?:\s+(?:tier|plan|forever))?|freemium)(?:$|\s*[·,.:(—-])/i.test(text)
  const amount = text.match(/^(?:from |starts at )?(USD|EUR|GBP|€|£)\s*(\d+(?:\.\d{1,2})?)(?=$|\s|\/)/i)
  if (!free && !amount) return {}
  const currency = amount?.[1]?.toUpperCase()
  return { offers: {
    '@type': 'Offer', price: free ? 0 : Number(amount![2]),
    ...(currency ? { priceCurrency: currency === '€' ? 'EUR' : currency === '£' ? 'GBP' : currency } : {}),
    ...(url.startsWith('https://') ? { url } : {}),
  } }
}
