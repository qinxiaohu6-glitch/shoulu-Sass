/**
 * Product pages live under `/products`. `/tools` is the utility hub.
 * `dr-checker` is that hub's Domain Rating page, so it can never be a product slug.
 */

export const RESERVED_PRODUCT_SLUGS = new Set(['dr-checker', 'seo-check'])

export function isReservedProductSlug(slug: string): boolean {
  return RESERVED_PRODUCT_SLUGS.has(slug.trim().toLowerCase())
}

/**
 * Old product URLs (`/tools/claude`, `/zh/tools/claude.html`) move to
 * `/products/…` in one hop. The hub and `/tools/dr-checker` stay put.
 */
export function productRedirect(pathname: string): string | null {
  const bare = pathname.replace(/\.html$/i, '').replace(/\/+$/, '') || '/'
  const zh = bare.startsWith('/zh/')
  const rest = zh ? bare.slice(3) : bare
  const match = rest.match(/^\/tools\/([^/]+)$/)
  if (!match) return null
  let slug = match[1] ?? ''
  try {
    slug = decodeURIComponent(slug)
  } catch {
    return null
  }
  if (!slug || isReservedProductSlug(slug)) return null
  return `${zh ? '/zh' : ''}/products/${slug}`
}

// A translated interface does not turn English-only copy into a Chinese review.
// Only editorially reviewed product translations can be linked as local pages.
export const translatedProducts = new Set(['unionuser'])
export function localizedPublicPath(path: string): string {
  const [bare = ''] = path.split(/[?#]/)
  const match = bare.match(/^\/zh\/(products|apps)\/([^/]+)$/)
  if (!match) return path
  const slug = match[2]!
  if (match[1] === 'products' && translatedProducts.has(slug)) return path
  if (match[1] === 'apps' && slug === 'submit') return path
  return path.slice(3)
}

/** Normalize public HTML paths only. Preserve case-sensitive tokens, OAuth, API and assets. */
export function canonicalHtmlPath(raw: string) {
  if (!raw.startsWith('/') || raw.includes('//') || !/^[a-z0-9_/-]+(?:\.html\/?)?$/i.test(raw) || /^\/(?:api|admin|auth|assets|_nuxt|payment|settings)(?:\/|$)/i.test(raw)) return raw
  const lower = raw.toLowerCase()
  let p = lower.replace(/\/+$/, '').replace(/\.html$/, '').replace(/\/index$/, '') || '/'
  p = p.replace(/^\/en(?=\/|$)/,'') || '/'
  // The single former article has a live product with the same subject.
  if (/^\/(?:zh\/)?spotlights\/peachchat$/.test(p)) return '/products/peachchat'
  p = p.replace(/^((?:\/zh)?)\/seo-check$/, '$1/tools/seo-check')
  p = p.replace(/^((?:\/zh)?)\/leaderboard$/, '$1/weekly')
  p = p.replace(/^((?:\/zh)?)\/dashboard$/, '$1/settings/submissions')
  if (/^\/(zh\/)?tools\.html\/?$/i.test(raw)) p = p.replace(/tools$/, 'products')
  return localizedPublicPath(productRedirect(p) ?? p)
}
