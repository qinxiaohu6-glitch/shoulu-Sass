import type { AppPlatform, AppStoreInfo } from '../types/app-store.ts'

const APPLE_HOSTS = new Set(['apps.apple.com', 'itunes.apple.com'])
const GOOGLE_HOST = 'play.google.com'
const PLATFORM_SET = new Set<AppPlatform>(['ios', 'android', 'macos'])

export class AppStoreError extends Error {
  readonly code: string
  readonly statusCode: number

  constructor(code: string, statusCode = 400) {
    super(code)
    this.code = code
    this.statusCode = statusCode
  }
}

export type ParsedStoreUrl = {
  platform: AppPlatform
  appId: string
  storeUrl: string
  country: string
}

export function parseAppStoreUrl(raw: unknown, requested?: unknown): ParsedStoreUrl {
  const text = String(raw ?? '').trim()
  if (!text || text.length > 1200 || /\s/.test(text)) throw new AppStoreError('invalid_store_url')
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new AppStoreError('invalid_store_url')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new AppStoreError('invalid_store_url')
  const platformHint = String(requested ?? '').trim().toLowerCase()
  if (platformHint && !PLATFORM_SET.has(platformHint as AppPlatform)) throw new AppStoreError('invalid_platform')

  const host = url.hostname.toLowerCase()
  if (APPLE_HOSTS.has(host)) {
    const id = url.pathname.match(/(?:^|\/)id(\d+)(?:\/|$)/i)?.[1]
    if (!id) throw new AppStoreError('unsupported_store_url')
    if (platformHint === 'android') throw new AppStoreError('platform_mismatch')
    const country = url.pathname.match(/^\/([a-z]{2})(?:\/|$)/i)?.[1]?.toLowerCase() || 'us'
    const hinted = platformHint as AppPlatform | ''
    const platform = hinted === 'macos' || url.searchParams.get('mt') === '12' || url.searchParams.get('platform') === 'mac'
      ? 'macos'
      : /\/(?:mac|macos)(?:\/|$)/i.test(url.pathname)
        ? 'macos'
        : 'ios'
    const canonical = `https://apps.apple.com/${country}/app/id${id}`
    return { platform, appId: id, storeUrl: canonical, country }
  }

  if (host === GOOGLE_HOST && url.pathname === '/store/apps/details') {
    const appId = String(url.searchParams.get('id') ?? '').trim()
    if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(appId)) throw new AppStoreError('unsupported_store_url')
    if (platformHint && platformHint !== 'android') throw new AppStoreError('platform_mismatch')
    const canonical = new URL('https://play.google.com/store/apps/details')
    canonical.searchParams.set('id', appId)
    const hl = url.searchParams.get('hl')
    if (hl && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(hl)) canonical.searchParams.set('hl', hl)
    return { platform: 'android', appId, storeUrl: canonical.toString(), country: '' }
  }

  throw new AppStoreError('unsupported_store_url')
}

export function emptyStoreInfo(parsed: ParsedStoreUrl): AppStoreInfo {
  return {
    platform: parsed.platform,
    appId: parsed.appId,
    storeUrl: parsed.storeUrl,
    name: '',
    developer: '',
    description: '',
    icon: '',
    screenshots: [],
    category: '',
    genres: [],
    version: '',
    updatedAt: '',
    releasedAt: '',
    priceLabel: '',
    rating: null,
    ratingCount: null,
    size: '',
    minimumOsVersion: '',
    ageRating: '',
  }
}
