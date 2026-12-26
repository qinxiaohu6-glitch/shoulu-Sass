import { listedRelated } from './listed-related'
/**
 * Submission intake — the site's only public write path.
 *
 * Ported from the old file store (`submissions.py`), including the rules that
 * were expensive to learn:
 *
 *  * `plan` is an **intent**, not an entitlement. Standard free listings require review. Eligible
 *    verified badges can publish automatically. Paying publishes on `paid_at` and makes the link
 *    dofollow. Approving an unpaid row publishes it as nofollow.
 *  * One live submission per domain. A directory that accepts the same site
 *    twice has to explain to the first submitter why the second listing exists.
 *  * Bounded: a hard cap and a per-IP quota, because an unbounded write
 *    endpoint on a public site is a spam target, not a feature.
 *  * Third-party text lands in our HTML, so markup is stripped here rather
 *    than trusted at render time.
 */

import { featureLine, productBullets } from '~~/shared/utils/product-profile'
import catalogJson from '~~/shared/content/catalog.json'
import { submissionTagError } from '~~/shared/utils/batch2'
import { appCategory } from './listing-topics'
import { categories, categoryBySlug, isoWeekId, slugify as slugifyText } from '~~/shared/utils/catalog'
import { listingLiveAtMs } from '~~/shared/utils/board-listing'
import {
  isPaidSubmissionPlan,
  listingFollow,
  normalizeSubmissionPlan,
  PAID_SUBMISSION_PLANS,
  submissionCopyIsRelaxed,
  submissionIsPublic,
} from '~~/shared/utils/listing-policy'
import { legalLogoUrl } from '~~/shared/utils/logo'
import { isReservedProductSlug } from '~~/shared/utils/product-routes'
import { publicProductName } from '~~/shared/utils/public-name'
import {
  LONG_MAX,
  LONG_MIN,
  NAME_MAX,
  NAME_MIN,
  SHORT_MAX,
  SHORT_MIN,
  textFloor,
} from '~~/shared/utils/submit-limits'
import type { DetailBlock, Tool } from '~~/shared/types/catalog'
import type { Db } from './db'
import { cleanAppStores } from './app-store.ts'
import { AppStoreError } from '../../shared/utils/store-link.ts'
import type { AppStoreInfo } from '../../shared/types/app-store.ts'

/* -------------------------------------------------------------------------
   limits
   ------------------------------------------------------------------------- */

const MAX_SUBMISSIONS = 20_000



const MAX_TAGS = 4

const STATUSES = ['pending', 'approved', 'rejected'] as const
export type Status = (typeof STATUSES)[number]

/**
 * Plans that were sold for money. `paid_at` is what makes the link dofollow.
 * It is not what makes an owner-approved page public.
 */
export const PAID_PLANS = PAID_SUBMISSION_PLANS
export const isPaidPlan = isPaidSubmissionPlan

/**
 * `publiclyListed` written as SQL.
 *
 * Approved is enough. A free row the owner published is on the site. A paid
 * row is on the site when payment succeeds, because payment sets `approved`.
 * Hide is `tool_overrides`, not this predicate.
 */
const PUBLIC_SQL = `status = 'approved'`

/* -------------------------------------------------------------------------
   catalogue index
   ------------------------------------------------------------------------- */

type CatalogIndex = {
  cats: Set<string>
  /** Tags are stored by their English name ("API"), not their slug. */
  tags: Set<string>
}

let index: CatalogIndex | null = null

function catalogIndex(): CatalogIndex {
  if (index) return index
  const data = catalogJson as unknown as {
    categories: { slug: string }[]
    tags: { name_en: string }[]
  }
  const cats = new Set<string>()
  for (const c of data.categories) if (c.slug) cats.add(c.slug)

  const tags = new Set<string>()
  for (const t of data.tags) if (t.name_en) tags.add(t.name_en)

  index = { cats, tags }
  return index
}

/* -------------------------------------------------------------------------
   normalisation
   ------------------------------------------------------------------------- */

const DOMAIN_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s.]{1,64}(\.[^@\s.]{1,63})+$/

/**
 * Bare registrable host from a URL, or null.
 *
 * `www.` is dropped so `https://www.foo.com` and `foo.com` collide on purpose:
 * the duplicate check is about the site, not the hostname someone typed.
 */
export function domainOf(url: string): string | null {
  let d = (url || '').trim().toLowerCase()
  d = d.replace(/^[a-z]+:\/\//, '')
  d = d.split('/')[0]!.split('?')[0]!.split('#')[0]!
  d = d.split('@').pop()!.split(':')[0]!
  d = d.replace(/^www\./, '').replace(/\.+$/, '')
  if (!d || d.length > 253) return null
  return DOMAIN_RE.test(d) ? d : null
}

export class SubmissionError extends Error {
  constructor(
    public code: string,
    public field?: string,
    public detail?: string,
  ) {
    super(code)
  }
}

/**
 * Return `[absoluteUrl, domain]` or throw.
 *
 * Only http(s) survives: a `javascript:` or `data:` URL in a listing is an
 * XSS payload with a friendly name.
 */
export function cleanUrl(raw: unknown): [string, string] {
  let u = String(raw ?? '').trim()
  if (!u || u.length > 300) throw new SubmissionError('invalid_url', 'url')
  if (/\s/.test(u)) throw new SubmissionError('invalid_url', 'url')

  const low = u.toLowerCase()
  if (!low.startsWith('http://') && !low.startsWith('https://')) {
    // ftp://, javascript:, data: — refuse rather than silently upgrading.
    if (u.includes('://')) throw new SubmissionError('invalid_url', 'url')
    u = `https://${u}`
  }

  const domain = domainOf(u)
  if (!domain) throw new SubmissionError('invalid_url', 'url')
  if (domain.endsWith('.local') || domain.endsWith('.internal')) {
    throw new SubmissionError('invalid_url', 'url')
  }
  return [u, domain]
}

const TAG_STRIP = /<[^>]{0,200}>/g

/** Strip markup, collapse whitespace, bound the length, refuse embedded links. */
export function cleanText(
  raw: unknown,
  field: string,
  minLen: number,
  maxLen: number,
  required = true,
  stripLinks = false,
): string {
  let s = String(raw ?? '').replace(TAG_STRIP, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  if (!s) {
    if (required) throw new SubmissionError('required', field)
    return ''
  }
  if (s.length < minLen) throw new SubmissionError('too_short', field)
  if (s.length > maxLen) s = s.slice(0, maxLen).trimEnd()
  const low = s.toLowerCase()
  // Links belong in the `url` field; links inside copy are how a listing turns
  // into an advert for something else. App copy is imported from the store and
  // routinely ends with the developer's privacy/terms URLs, so for apps the
  // links are removed instead of rejecting text the submitter never wrote.
  if (low.includes('http://') || low.includes('https://')) {
    if (!stripLinks) throw new SubmissionError('no_links', field)
    s = s.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim()
    if (!s) {
      if (required) throw new SubmissionError('required', field)
      return ''
    }
  }
  return s
}

function slugify(name: string, domain: string): string {
  let base = (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '')
  if (base.length < 2) {
    // Chinese / non-Latin names produce nothing usable — fall back to the
    // domain, which is always ASCII.
    base = domain.split('.')[0]!.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'product'
  }
  return base
}

/* -------------------------------------------------------------------------
   validation
   ------------------------------------------------------------------------- */

export type CleanSubmission = {
  listing_type: 'website' | 'app'
  app_stores: AppStoreInfo[]
  url: string
  domain: string
  name: string
  short: string
  long: string
  category: string
  tags: string[]
  email: string
  logo: string
  maker: string
  plan: string
  slot: string
  features: { title: string; desc: string }[]
  publisher: Record<string, string>
  pricingLabel: string
  pricingUrl: string
}

export function validate(payload: unknown): CleanSubmission {
  if (!payload || typeof payload !== 'object') throw new SubmissionError('bad_payload')
  const body = payload as Record<string, unknown>
  const cat = catalogIndex()
  const rawType = String(body.listing_type ?? 'website').trim().toLowerCase()
  if (rawType !== 'website' && rawType !== 'app') throw new SubmissionError('bad_listing_type')
  const listing_type = rawType
  let app_stores: AppStoreInfo[] = []
  if (listing_type === 'app') {
    try {
      app_stores = cleanAppStores(body.app_stores)
    } catch (error) {
      throw new SubmissionError(error instanceof AppStoreError ? error.code : 'app_store_required', 'app_stores')
    }
  }

  // App-store hosts are shared by millions of listings, so their domain is not
  // an identity. Websites retain the original domain-based duplicate rule.
  const candidateUrl = listing_type === 'app' ? app_stores[0]!.storeUrl : body.url || body.website
  const [url, domain] = cleanUrl(candidateUrl)

  // Plan is read before the copy is measured, because the tier decides whether
  // a length floor applies at all. See `submit-limits.ts`: a buyer who is
  // paying is not in a writing contest, and a rejected field at this point is
  // a lost order rather than a saved review slot.
  // "ad" is a weekly placement and the three paid tiers are one-time listings.
  // They share one queue because the flow is identical up to payment: someone
  // fills the form, an operator confirms the money, the record is what the
  // invoice is written from. Collapsing them into "free" would bury a paid
  // order with no way to tell it apart; collapsing them into each other would
  // have the operator invoice the wrong amount.
  // Free requires approval. Boost publishes on payment. A missing or
  // unknown plan is free. Standard, Featured and Pro are not sold again.
  const planDecision = normalizeSubmissionPlan(body.plan)
  if (!planDecision.ok) throw new SubmissionError(planDecision.code, 'plan')
  const plan = planDecision.plan
  const paid = isPaidPlan(plan)
  const relaxed = submissionCopyIsRelaxed(paid, listing_type)

  const importedPrimary = app_stores[0]
  const importedDescription = String(importedPrimary?.description ?? '').replace(/https?:\/\/\S+/gi, '')
  if (!body.name) body.name = importedPrimary?.name ?? ''
  if (!body.short) body.short = importedDescription.slice(0, SHORT_MAX)
  if (!body.long) body.long = importedDescription
  const name = publicProductName(
    cleanText(body.name, 'name', textFloor(relaxed, NAME_MIN), NAME_MAX),
  )
  const isAppListing = listing_type === 'app'
  const short = cleanText(body.short, 'short', textFloor(relaxed, SHORT_MIN), SHORT_MAX, true, isAppListing)
  const long = cleanText(body.long, 'long', textFloor(relaxed, LONG_MIN), LONG_MAX, false, isAppListing)

  const importedCategory = app_stores.find((store) => store.category)?.category ?? ''
  const category = listing_type === 'app'
    ? appCategory(cleanText(importedCategory, 'category', 0, 100, false))
    : String(body.category ?? '').trim().toLowerCase()
  if (listing_type === 'website' && !cat.cats.has(category)) throw new SubmissionError('bad_category', 'category')

  let rawTags: unknown = listing_type === 'app' ? [] : body.tags ?? []
  if (typeof rawTags === 'string') rawTags = rawTags.split(/[,\s]+/).filter(Boolean)
  // The form posts tag *slugs* while the catalogue stores tools with tag
  // *names* ("API"), so accept either and normalise to the name. Dropping an
  // unknown value silently is right: tags are decoration, not a gate.
  const bySlug = new Map<string, string>()
  for (const t of (catalogJson as unknown as { tags: { slug: string; name_en: string }[] }).tags) {
    if (t.slug && t.name_en) {
      bySlug.set(t.slug, t.name_en)
      bySlug.set(t.name_en.toLowerCase(), t.name_en)
    }
  }
  const tags: string[] = []
  for (const t of Array.isArray(rawTags) ? rawTags : []) {
    const raw = String(t).trim()
    const tag = bySlug.get(raw.toLowerCase()) ?? raw
    if (cat.tags.has(tag) && !tags.includes(tag)) tags.push(tag)
    if (tags.length >= MAX_TAGS) break
  }
  const tagError = listing_type === 'app' ? null : submissionTagError(category, tags)
  if (tagError) throw new SubmissionError(tagError, 'tags')

  const email = String(body.email ?? '').trim()
  if (email && !EMAIL_RE.test(email)) throw new SubmissionError('bad_email', 'email')

  // Every listing needs a reachable address: the receipt, the review outcome
  // and any refund all go there, and a free listing with no email can never be
  // told it was rejected. The form marks the field required; this is the
  // server-side half, so a direct API call cannot skip it.
  if (!email) throw new SubmissionError('email_required', 'email')

  // A listing without a loadable logo must not enter the queue. Illegal
  // values are rejected rather than stored as an empty string. Rows already
  // in the queue are not touched here — the review page badges a missing logo
  // so an operator can see them; this function does not delete those rows.
  const logoInput = String(body.logo || importedPrimary?.icon || '').trim()
  const logo = legalLogoUrl(logoInput)
  if (!logoInput) throw new SubmissionError('logo_required', 'logo')
  if (!logo) throw new SubmissionError('bad_logo', 'logo')

  // An ad order has to remember *which* slot was bought. Without it the
  // operator sees "$29 — weekly ad" and cannot tell board from rail.
  let slot = String(body.slot ?? '').trim().toLowerCase()
  if (plan !== 'ad' || !['board', 'sidebar'].includes(slot)) slot = ''

  const maker = cleanText(body.maker || importedPrimary?.developer, 'maker', 0, 60, false)

  const features = cleanFeatures(body.features)
  const pricingLabel = cleanText(body.pricing_label ?? body.pricingLabel, 'pricing_label', 0, 80, false)
  let pricingUrl = String(body.pricing_url ?? body.pricingUrl ?? '').trim()
  if (pricingUrl && !/^https:\/\//i.test(pricingUrl)) pricingUrl = ''
  pricingUrl = pricingUrl.slice(0, 300)

  return {
    listing_type,
    app_stores,
    url,
    domain,
    name,
    short,
    long,
    category,
    tags,
    email,
    logo,
    maker,
    plan,
    slot,
    features,
    publisher: Object.fromEntries(['stage','role','social','companySocial','linkedIn','related','openSource','sponsorship','deal','coupon','platformUrl','platformUrl2','platformUrl3','platformUrl4','platformUrl5'].flatMap(key => {
      const value = String((body.publisher as Record<string, unknown> | undefined)?.[key] ?? '').trim().slice(0, 300)
      return value ? [[key, value]] : []
    })),
    pricingLabel,
    pricingUrl,
  }
}

function cleanFeatures(value: unknown): { title: string; desc: string }[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\n+/).flatMap(line => {
          const bullets = productBullets(line)
          return bullets.length ? bullets : [line]
        })
      : []
  const out: { title: string; desc: string }[] = []
  for (const item of raw) {
    if (out.length >= 8) break
    if (typeof item === 'string') {
      const line = item.replace(/\s+/g, ' ').trim()
      if (line && !/https?:\/\//i.test(line)) {
        const { title, desc } = featureLine(line)
        // Match the existing field limits without silently cutting a word in half.
        const summary = desc.length <= 200 ? desc : desc.slice(0, 199).replace(/\s+\S*$/, '') + '…'
        if (title || summary) out.push({ title, desc: summary })
      }
      continue
    }
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const title = String(entry.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    const desc = String(entry.desc ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    if (title || desc) out.push({ title, desc })
  }
  return out
}

/* -------------------------------------------------------------------------
   record shape
   ------------------------------------------------------------------------- */

export type SubmissionRow = {
  id: string
  listing_type: 'website' | 'app'
  app_stores: string
  slug: string
  url: string
  domain: string
  name: string
  short: string
  long_desc: string
  category: string
  tags: string
  email: string
  logo: string
  maker: string
  plan: string
  slot: string
  status: Status
  paid_at: number | null
  payment_ref: string
  awaiting_payment: number
  created_at: number
  updated_at: number
  reviewed_at: number | null
  reviewer: string
  notes: string
  ip_hash: string
  owner_sub: string
  owner_email: string
  badge_page?: string
  badge_key?: string
  badge_missing_since?: number
  publisher_details?: string
  intake?: string
  /**
   * Owner's link choice for an unpaid row: `dofollow`, `nofollow`, or `''`
   * for the default (nofollow). Absent on a database that has not added the
   * column yet; that absence is the same default.
   */
  link_follow?: string
  /** '' until the operator writes editorial copy in the review queue. */
  detail_en: string
  detail_zh: string
  /** JSON array of bare screenshot filenames or absolute image URLs. */
  shots: string
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return `s_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

/**
 * The slug this domain had the last time its listing was deleted.
 *
 * Preserve indexed links when a domain is removed and later submitted again.
 *
 * The row is written by `deleteAdminTool()`. Empty means "never listed before".
 */
async function rememberedSlug(db: Db, domain: string): Promise<string> {
  const row = await db
    .prepare('SELECT slug FROM product_slug_alias WHERE domain = ? ORDER BY created_at DESC LIMIT 1')
    .bind(domain)
    .first<{ slug: string }>()
  return String(row?.slug ?? '').trim()
}

/** Catalogue slugs, reserved routes and other live submissions all block a slug. */
async function slugIsFree(db: Db, slug: string): Promise<boolean> {
  if (!slug) return false
  if (isReservedProductSlug(slug)) return false
  // A retired preset has no bundled row. Do not let a paying publisher
  // inherit its 410, or shadow an existing listing edited in the directory.
  const hit = await db.prepare(
    `SELECT 1 AS x FROM submissions WHERE slug = ?
     UNION ALL SELECT 1 FROM dir_tool WHERE slug = ? AND status <> 'deleted'
     UNION ALL SELECT 1 FROM tool_overrides WHERE slug = ? AND (hidden = 1 OR removed = 1)
     LIMIT 1`,
  ).bind(slug, slug, slug).first()
  return !hit
}

async function uniqueSlug(db: Db, name: string, domain: string, identityFallback = ''): Promise<string> {
  const base = slugify(name, identityFallback || domain)

  // Website products keep their remembered address. App entries share store
  // hostnames, so their fallback identity is the app ID and host aliases must
  // never be reused across unrelated apps.
  const remembered = identityFallback ? '' : await rememberedSlug(db, domain)
  if (remembered && (await slugIsFree(db, remembered))) return remembered

  let candidate = base
  let n = 2
  while (!(await slugIsFree(db, candidate))) candidate = `${base}-${n++}`
  return candidate
}

// The public lookup returns only a live detail path. Pending receipts stay private.
export async function listedPath(db: Db, url: string, store?: { platform: string; appId: string }) {
  const visible = `NOT EXISTS (SELECT 1 FROM tool_overrides o WHERE o.slug=s.slug AND (o.hidden=1 OR o.removed=1))`
  const row = store
    ? await db.prepare(`SELECT s.slug FROM submission_store_identity i JOIN submissions s ON s.id=i.submission_id
        WHERE i.platform IN (?,?) AND i.app_id=? AND s.listing_type='app' AND s.status='approved' AND ${visible} LIMIT 1`)
        .bind(store.platform, store.platform === 'ios' ? 'macos' : store.platform === 'macos' ? 'ios' : 'android', store.appId).first<{ slug: string }>()
    : await db.prepare(`SELECT s.slug FROM submissions s WHERE s.domain=? AND s.listing_type='website'
        AND s.status='approved' AND ${visible} LIMIT 1`).bind(domainOf(url)).first<{ slug: string }>()
  if (row) return (store ? '/apps/' : '/products/') + row.slug
  if (store) return null
  const slug = await curatedDomainSlug(db, domainOf(url))
  return slug ? '/products/' + slug : null
}

async function curatedDomainSlug(db: Db, domain: string | null) {
  if (!domain) return null
  const { results } = await db.prepare(`SELECT t.slug, t.url FROM dir_tool t
    WHERE t.status='approved' AND NOT EXISTS (SELECT 1 FROM tool_overrides o
      WHERE o.slug=t.slug AND (o.hidden=1 OR o.removed=1))`).all<{ slug: string; url: string }>()
  return results.find(row => domainOf(row.url) === domain)?.slug
}

export type CreateOptions = {
  badgeRequest?: { page: string; key: string }
  admin?: boolean
  ipHash?: string
  owner?: { sub?: string; email?: string } | null
}

/**
 * Validate, de-duplicate and store a new submission.
 *
 * `owner` is the signed-in account when there is one. It is what makes "My
 * submissions" follow a person across browsers; an anonymous submission simply
 * has no owner and can only be tracked locally.
 */
export async function createSubmission(
  db: Db,
  payload: unknown,
  opts: CreateOptions = {},
): Promise<SubmissionRow> {
  const body = validate(payload)

  if (body.publisher.related && !(await listedRelated(db, body.publisher.related, true)).length) {
    throw new SubmissionError('bad_payload', 'related')
  }
  if (body.listing_type === 'website') {
    const live = await db
      .prepare(
        "SELECT id FROM submissions WHERE listing_type = 'website' AND domain = ? AND status IN ('pending','approved') LIMIT 1",
      )
      .bind(body.domain)
      .first<{ id: string }>()
    if (live) throw new SubmissionError('duplicate', 'url', live.id)
    if (await curatedDomainSlug(db, body.domain)) throw new SubmissionError('duplicate', 'url')
  } else {
    for (const store of body.app_stores) {
      const live = await db.prepare(`SELECT s.id FROM submission_store_identity i JOIN submissions s ON s.id=i.submission_id
        WHERE i.platform IN (?,?) AND i.app_id=? AND s.status IN ('pending','approved') LIMIT 1`)
        .bind(store.platform, store.platform === 'ios' ? 'macos' : store.platform === 'macos' ? 'ios' : 'android', store.appId).first<{ id: string }>()
      if (live) throw new SubmissionError('duplicate_app', 'app_stores', live.id)
    }
  }
  const intake = isPaidPlan(body.plan) ? 'paid' : opts.badgeRequest ? 'badge_pending' : opts.admin ? 'owner' : 'standard'
  if (intake === 'standard') {
    const total = await db.prepare('SELECT COUNT(*) AS n FROM submissions').first<{ n: number }>()
    if ((total?.n ?? 0) >= MAX_SUBMISSIONS) throw new SubmissionError('closed')
  }

  const now = Math.floor(Date.now() / 1000)
  const primaryStore = body.app_stores[0]
  const slug = await uniqueSlug(
    db,
    body.name,
    body.domain,
    primaryStore ? `${primaryStore.platform}-${primaryStore.appId}` : '',
  )

  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randomId()
    try {
      await db
        .prepare(
          `INSERT INTO submissions (
             id, slug, listing_type, app_stores, url, domain, name, short, long_desc, category,
             tags, email, logo, maker, plan, slot, status, paid_at, payment_ref, awaiting_payment,
             created_at, updated_at, reviewed_at, reviewer, notes, ip_hash, owner_sub, owner_email, intake, badge_page,badge_key,badge_next,shots,publisher_details,mail_locale
           ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',NULL,'',?,?,?,NULL,'','',?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          slug,
          body.listing_type,
          JSON.stringify(body.app_stores),
          body.url,
          body.domain,
          body.name,
          body.short,
          body.long,
          body.category,
          JSON.stringify(body.tags),
          // The form's own field first, then the signed-in account. The source
          // only ever had the second one, so a signed-in submitter who left the
          // field blank would otherwise store an empty address and have nowhere
          // to send the receipt.
          body.email || opts.owner?.email || '',
          body.logo,
          body.maker,
          body.plan,
          body.slot,
          isPaidPlan(body.plan) ? 1 : 0,
          now,
          now,
          opts.ipHash ?? '',
          String(opts.owner?.sub ?? ''),
          String(opts.owner?.email ?? '').toLowerCase(),
          intake, opts.badgeRequest?.page ?? '', opts.badgeRequest?.key ?? '', intake === 'badge_pending' ? now : 0,
          JSON.stringify(normalizeShots((payload as Record<string, unknown>).shots)), JSON.stringify(body.publisher),
          (payload as Record<string, unknown>).locale === 'zh' ? 'zh' : 'en',
        )
        .run()

      if (body.features.length || body.pricingLabel || body.pricingUrl) {
        const detail = JSON.stringify({
          how_to_use: [],
          features: body.features,
          use_cases: [],
          pros: [],
          cons: [],
          faqs: [],
          ...(body.pricingLabel || body.pricingUrl
            ? { pricing: { label: body.pricingLabel, url: body.pricingUrl } }
            : {}),
        })
        await db.prepare('UPDATE submissions SET detail_en = ? WHERE id = ?').bind(detail, id).run()
      }

      const row = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first<SubmissionRow>()
      if (!row) throw new SubmissionError('internal_error')
      return row
    } catch (err) {
      // A primary-key collision on a 4-byte random id is unlikely but not
      // impossible; retrying is cheaper than a longer id.
      const message = String(err) + ' ' + String((err as Error)?.cause ?? '')
      for (const code of ['global_daily_limit', 'personal_daily_limit', 'duplicate_app']) {
        if (message.includes(code)) throw new SubmissionError(code)
      }
      if (message.includes('duplicate_website')) throw new SubmissionError('duplicate', 'url')
      if (attempt === 4 || !message.includes('submissions.id')) throw err
    }
  }
  throw new SubmissionError('internal_error')
}

/**
 * What the submitter is allowed to see back.
 *
 * No `ip_hash`, no reviewer notes, no payment reference: those are either
 * about someone else's privacy or about the owner's bookkeeping. Everything
 * here is what the person typed in, plus where the record has got to.
 */
export function publicRecord(row: SubmissionRow) {
  return {
    id: row.id,
    slug: row.slug,
    listing_type: row.listing_type || 'website',
    app_stores: safeAppStores(row.app_stores),
    name: row.name,
    url: row.url,
    domain: row.domain,
    short: row.short,
    category: row.category,
    plan: row.plan,
    slot: row.slot || '',
    status: row.status,
    awaiting_payment: Boolean(row.awaiting_payment),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

/**
 * The submitter's own order: what they typed, where it got to, and what they paid.
 *
 * `publicRecord` stops at "what you typed and where it got to" on purpose. A
 * payment date and a payment reference are about money, so they are added here —
 * in a shape that is only ever built for the account that owns the row. Keeping
 * them out of `publicRecord` means a future public listing cannot leak them by
 * accident, which is a mistake that would be invisible until it was indexed.
 */
export function ownerRecord(row: SubmissionRow) {
  return {
    ...publicRecord(row),
    // The settings list draws a 40px thumb per row (the source's
    // `DirectoryListIcon`), and `publicRecord` deliberately carries no logo.
    // This shape is only ever built for the row's own owner, so the logo is
    // safe here and stays out of the public payload.
    intake: row.intake || 'legacy',
    badge_page: row.badge_page || '',
    logo: row.logo,
    paid_at: row.paid_at,
    payment_ref: row.payment_ref || '',
  }
}

/** The admin queue needs the address to reply to, so it is a separate shape. */
export function adminRecord(row: SubmissionRow) {
  return {
    badge_auto: row.reviewer === 'badge-auto',
    publisher_details: row.publisher_details || '{}',
    intake: row.intake ?? 'legacy',
    ...publicRecord(row),
    email: row.email,
    maker: row.maker,
    tags: safeTags(row.tags),
    paid_at: row.paid_at,
    link_follow: String(row.link_follow || ''),
    follow: listingFollow({
      paidAt: row.paid_at,
      plan: row.plan,
      linkFollow: row.link_follow,
    }),
    notes: row.notes || '',
    logo: row.logo,
    long_desc: row.long_desc,
    detail_en: parseDetail(row.detail_en),
    detail_zh: parseDetail(row.detail_zh),
    shots: safeShots(row.shots),
  }
}

/** `tags` is stored as a JSON string; a malformed one must not 500 the queue. */
function safeTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

function safeAppStores(raw: string): AppStoreInfo[] {
  try {
    return cleanAppStores(JSON.parse(raw || '[]'))
  } catch {
    return []
  }
}

/* -------------------------------------------------------------------------
   editorial detail — operator-written copy, never submitter-written
   ------------------------------------------------------------------------- */

const EMPTY_DETAIL: DetailBlock = {
  how_to_use: [],
  features: [],
  use_cases: [],
  pros: [],
  cons: [],
  faqs: [],
}

/**
 * Read a stored `DetailBlock` defensively.
 *
 * Rows written before the migration have no such column at all (`undefined`),
 * and a hand-edited row may hold anything. Neither may take a public page down:
 * an unreadable block is simply "no editorial copy yet", which is the state
 * the detail page already knows how to render.
 */
function parseDetail(raw: unknown): DetailBlock {
  if (typeof raw !== 'string' || !raw.trim()) return { ...EMPTY_DETAIL }
  try {
    const value = JSON.parse(raw) as Partial<DetailBlock> | null
    if (!value || typeof value !== 'object') return { ...EMPTY_DETAIL }
    const lines = (v: unknown): string[] =>
      Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 20) : []
    const pairs = (v: unknown) =>
      Array.isArray(v)
        ? v
            .map((item) => {
              const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
              return { title: String(entry.title ?? ''), desc: String(entry.desc ?? '') }
            })
            .filter((item) => item.title || item.desc)
            .slice(0, 20)
        : []
    const pricingLabel = String(value.pricing?.label ?? '').trim().slice(0, 80)
    let pricingUrl = String(value.pricing?.url ?? '').trim().slice(0, 300)
    if (pricingUrl && !/^https:\/\//i.test(pricingUrl)) pricingUrl = ''
    return {
      ...(typeof value.content_modified === 'string' ? { content_modified: value.content_modified } : {}),
      ...(typeof value.overview === 'string' ? { overview: value.overview.slice(0, 1600) } : {}),
      ...(typeof value.reviewed_on === 'string' ? { reviewed_on: value.reviewed_on } : {}),
      how_to_use: lines(value.how_to_use),
      features: pairs(value.features),
      use_cases: pairs(value.use_cases),
      pros: lines(value.pros),
      cons: lines(value.cons),
      faqs: Array.isArray(value.faqs)
        ? value.faqs
            .map((item) => {
              const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
              return { q: String(entry.q ?? ''), a: String(entry.a ?? '') }
            })
            .filter((item) => item.q || item.a)
            .slice(0, 20)
        : [],
      ...(pricingLabel || pricingUrl ? { pricing: { label: pricingLabel, url: pricingUrl } } : {}),
    }
  } catch {
    return { ...EMPTY_DETAIL }
  }
}

function safeShots(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean).slice(0, 8) : []
  } catch {
    return []
  }
}

function hasDetail(block: DetailBlock): boolean {
  return (
    Boolean(block.overview || block.content_modified || block.reviewed_on) ||
    block.how_to_use.length > 0 ||
    block.features.length > 0 ||
    block.use_cases.length > 0 ||
    block.pros.length > 0 ||
    block.cons.length > 0 ||
    block.faqs.length > 0 ||
    Boolean(block.pricing?.label || block.pricing?.url)
  )
}

/** Small public projection for crawl indexes, without vote counts, assets or private form data. */
export async function listPublishedReferences(db: Db) {
  type Reference = Pick<SubmissionRow, 'slug' | 'listing_type' | 'url' | 'name' | 'short' | 'updated_at'>
  const { results } = await db.prepare(
    `SELECT slug, listing_type, url, name, short, updated_at FROM submissions
     WHERE ${PUBLIC_SQL} AND listing_type IN ('website', 'app') ORDER BY slug`,
  ).all<Reference>()
  return results
}

/** Unix seconds → the `YYYY-MM-DD` the catalogue stores. */
function isoDate(seconds: number): string {
  return new Date(Number(seconds) * 1000).toISOString().slice(0, 10)
}

/**
 * A category that resolves to a catalogue slug, or ''.
 *
 * Rows written by the old file store — and anything seeded by hand — may carry
 * the display name ("Developer Tools") instead of the slug ("coding"). The
 * catalogue is the authority, so the name is matched against it; only then is
 * the value slugified as a last guess. An unknown value becomes empty and the
 * page drops the category link, rather than pointing at a `/categories/…` that
 * 404s.
 */
export function categoryOf(raw: string): string {
  const value = String(raw || '').trim()
  if (!value) return ''
  if (categoryBySlug(value)) return value
  const lower = value.toLowerCase()
  const byName = categories.find(
    (c) => c.name_en.toLowerCase() === lower || c.name_zh === value,
  )
  if (byName) return byName.slug
  const guess = slugifyText(value)
  return guess && categoryBySlug(guess) ? guess : ''
}

/**
 * A published submission expressed as a catalogue `Tool`.
 *
 * The detail page, the cards and the JSON-LD all speak `Tool`, so the mapping
 * happens once here instead of teaching every consumer a second record shape.
 * What the operator wrote in the review queue is passed through verbatim;
 * what nobody wrote is still not invented:
 *
 *  * `shots` / `detail_*` stay empty until an operator fills them in. A gallery
 *    of images we have never seen would be a picture of a different product.
 *  * the `_zh` short/long copies equal the `_en` ones. The submitter wrote one
 *    description; machine-translating it would put words in their mouth. Only
 *    the editorial sections can carry a real translation, written by a human.
 *  * `featured_until` stays empty. A feature *window* is a schedule, and there
 *    is no schedule on a submission — claiming one would expire a paid listing
 *    at a date nobody sold.
 */
export type PublicToolRow = Pick<SubmissionRow,
  'slug' | 'name' | 'short' | 'url' | 'logo' | 'category' | 'tags' | 'plan' | 'paid_at' |
  'created_at' | 'reviewed_at' | 'maker' | 'status' | 'listing_type' | 'link_follow'
> & Partial<Pick<SubmissionRow, 'long_desc' | 'detail_en' | 'detail_zh' | 'shots' | 'app_stores'>>

export function publicTool(row: PublicToolRow, votesWeek = 0): Tool {
  const votes = Number(votesWeek) || 0
  const detailEn = parseDetail(row.detail_en ?? '')
  const detailZh = parseDetail(row.detail_zh ?? '')
  const liveMs = listingLiveAtMs({
    plan: row.plan,
    paidAt: row.paid_at,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  })
  return {
    slug: row.slug,
    listing_type: row.listing_type || 'website',
    app_stores: row.listing_type === 'app' ? safeAppStores(row.app_stores ?? '[]') : [],
    name_en: row.name,
    name_zh: row.name,
    short_en: row.short,
    short_zh: row.short,
    long_en: row.long_desc ?? '',
    long_zh: row.long_desc ?? '',
    url: row.url,
    logo: row.logo,
    category: categoryOf(row.category) || (row.listing_type === 'app' ? appCategory(row.category) : ''),
    tags: safeTags(row.tags),
    status: row.status,
    is_featured: false,
    // Money paid, not "the owner published it". Rank and the sponsored mark
    // still follow the invoice. The outbound rel follows `follow`.
    is_paid: isPaidPlan(row.plan) && Boolean(row.paid_at),
    follow: listingFollow({
      paidAt: row.paid_at,
      plan: row.plan,
      linkFollow: row.link_follow,
    }),
    featured_until: '',
    // Which tier was paid for. The homepage offer slots read this so a real
    // Featured or Pro order can replace its recruit card. Board order uses
    // `is_paid` (the invoice), not this string. It does not change the
    // dofollow flag or what checkout charges.
    plan: row.plan,
    votes_total: votes,
    votes_week: votes,
    created_at: isoDate(row.created_at),
    ...(liveMs == null ? {} : { live_at: new Date(liveMs).toISOString() }),
    maker: row.maker || '',
    shots: safeShots(row.shots ?? '[]'),
    // Only attach a locale block when the operator actually wrote one.
    // `detailFor()` falls back to English when `detail_zh` is *absent*, so an
    // empty object here would hide the English copy on the Chinese page.
    ...(hasDetail(detailEn) ? { detail_en: detailEn } : {}),
    ...(hasDetail(detailZh) ? { detail_zh: detailZh } : {}),
  }
}

/* -------------------------------------------------------------------------
   review and payment — the owner's side of the loop
   ------------------------------------------------------------------------- */

export type AdminAction = 'approve' | 'reject' | 'payment'

/**
 * Approved is on the site. `paid_at` chooses dofollow, not visibility.
 * `tool_overrides.hidden` is what takes a live page down.
 */
export function publiclyListed(row: SubmissionRow): boolean {
  return submissionIsPublic(row.status)
}

export async function getSubmission(db: Db, id: string): Promise<SubmissionRow | null> {
  if (!id) return null
  return db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first<SubmissionRow>()
}

/**
 * The public face of a submission, found by the slug its URL carries.
 *
 * The `publiclyListed` gate is applied here rather than at the call site so
 * that a pending record, a rejected one and a paid-but-unpaid one all answer
 * exactly like a slug that never existed. A detail page that could tell those
 * apart would leak the review queue.
 */
export async function getPublicBySlug(
  db: Db,
  slug: string,
  listingType: 'website' | 'app' = 'website',
): Promise<SubmissionRow | null> {
  if (!slug) return null
  const row = await db
    .prepare('SELECT * FROM submissions WHERE slug = ? AND listing_type = ?')
    .bind(slug, listingType)
    .first<SubmissionRow>()
  if (!row || !publiclyListed(row)) return null
  return row
}

export async function listSubmissions(
  db: Db,
  status: string | null,
  limit = 200,
): Promise<SubmissionRow[]> {
  const capped = Math.max(1, Math.min(500, limit))
  const stmt = status && (STATUSES as readonly string[]).includes(status)
    ? db
        .prepare("SELECT * FROM submissions WHERE status = ? ORDER BY CASE WHEN status='pending' AND intake='badge' THEN 0 ELSE 1 END, created_at DESC LIMIT ?")
        .bind(status, capped)
    : db.prepare("SELECT * FROM submissions ORDER BY CASE WHEN status='pending' AND intake='badge' THEN 0 ELSE 1 END, created_at DESC LIMIT ?").bind(capped)
  const res = await stmt.all<SubmissionRow>()
  return res.results
}

export async function listByOwner(db: Db, sub: string, limit = 200): Promise<SubmissionRow[]> {
  if (!sub) return []
  const res = await db
    .prepare('SELECT * FROM submissions WHERE owner_sub = ? ORDER BY created_at DESC LIMIT ?')
    .bind(sub, Math.max(1, Math.min(500, limit)))
    .all<SubmissionRow>()
  return res.results
}

/**
 * Every live submission as a catalogue `Tool`, newest first.
 *
 * This is what the listing pages merge with the static catalogue: without it a
 * published listing has a URL but no way to be found, which is the same as not
 * being published. Votes come from the same table the vote button writes to, so
 * the count on a card is never a number nobody can move.
 */
export async function listPublishedTools(
  db: Db,
  limit = 500,
  listingType: 'website' | 'app' = 'website',
  cardsOnly = false,
  category?: string,
): Promise<Tool[]> {
  // Keep generated galleries off the directory payload. Only the homepage sample
  // renders a screenshot. Publisher-supplied images remain available on cards.
  const columns = cardsOnly
    ? `slug, name, short, url, logo, category, tags, plan, paid_at, created_at, reviewed_at, maker,
       status, listing_type, link_follow,
       CASE WHEN slug <> 'unionuser' AND shots LIKE '["https://dirtool-shots.pages.dev/%.webp"]'
         THEN '' ELSE shots END AS shots`
    : '*'
  const { results } = await db
    .prepare(`SELECT ${columns} FROM submissions WHERE ${PUBLIC_SQL} AND listing_type = ?${category ? ' AND category = ?' : ''} ORDER BY created_at DESC LIMIT ?`)
    .bind(listingType, ...(category ? [category] : []), Math.max(1, Math.min(2000, limit)))
    .all<SubmissionRow>()

  if (!results.length) return []

  // One grouped query rather than one per row: a listing page can carry the
  // whole directory and a per-row count would be N round trips.
  const { results: tallies } = await db
    .prepare('SELECT slug, COUNT(*) AS n FROM votes WHERE week = ? GROUP BY slug')
    .bind(isoWeekId())
    .all<{ slug: string; n: number }>()
  const votes = new Map(tallies.map((row) => [row.slug, Number(row.n)]))

  return results.map((row) => publicTool(row, votes.get(row.slug) ?? 0))
}

/**
 * Approve or reject.
 *
 * Rejecting keeps the record: a domain that was turned down must not be able
 * to re-submit the same thing silently.
 *
 * Approving publishes the row whether or not it has been paid. Payment is
 * what makes the link dofollow; it is not a gate on the owner's decision.
 * This writes one row. It does not convert, approve, or delete the rest of
 * the queue.
 */
export async function reviewSubmission(
  db: Db,
  id: string,
  action: 'approve' | 'reject',
  notes = '',
  publicReason = '',
): Promise<SubmissionRow> {
  const row = await getSubmission(db, id)
  if (!row) throw new SubmissionError('not_found')
  if (action === 'approve' && row.plan === 'free' && ['badge_pending','badge_expired'].includes(row.intake || '')) throw new SubmissionError('badge_missing')
  const now = Math.floor(Date.now() / 1000)
  await db
    .prepare(
      'UPDATE submissions SET status = ?, notes = ?, public_reason = ?, reviewed_at = ?, reviewer = ?, updated_at = ? WHERE id = ?',
    )
    .bind(action === 'approve' ? 'approved' : 'rejected', notes.slice(0, 500), action === 'reject' ? publicReason.trim().slice(0, 500) : '', now, 'admin', now, id)
    .run()
  return (await getSubmission(db, id))!
}

/**
 * Payment confirmed → the listing goes live without an editorial decision.
 *
 * Free badge approvals are handled separately and never create a payment.
 */
export async function confirmPayment(db: Db, id: string, ref = ''): Promise<SubmissionRow> {
  const row = await getSubmission(db, id)
  if (!row) throw new SubmissionError('not_found')
  // A free-queue row is not a paid order. Publishing it here would skip the
  // submission fee. Convert it to the paid plan first; this function does not.
  if (!isPaidPlan(row.plan)) throw new SubmissionError('payment_required')
  const now = Math.floor(Date.now() / 1000)
  await db
    .prepare(
      `UPDATE submissions
          SET paid_at = ?, payment_ref = ?, status = 'approved', awaiting_payment = 0,
              reviewed_at = ?, reviewer = 'payment', updated_at = ?
        WHERE id = ?`,
    )
    .bind(now, ref.slice(0, 120), now, now, id)
    .run()
  return (await getSubmission(db, id))!
}

/**
 * The follow choice is a column added after the table. Checked on each write
 * so a database that does not have the column yet can still be read, and the
 * first save adds it. Public pages only `SELECT *`, so a missing column is
 * just an absent field.
 */
export async function ensureLinkFollowColumn(db: Db): Promise<void> {
  const cols = await db.prepare('PRAGMA table_info(submissions)').all<{ name: string }>()
  if (!cols.results.some((col) => col.name === 'link_follow')) {
    await db.prepare("ALTER TABLE submissions ADD COLUMN link_follow TEXT NOT NULL DEFAULT ''").run()
  }
}

/**
 * Owner's link choice for one unpaid submission.
 *
 * A row that has been paid stays dofollow. This does not publish, unpublish,
 * or touch any other row.
 */
export async function setSubmissionFollow(
  db: Db,
  id: string,
  follow: 'dofollow' | 'nofollow',
): Promise<SubmissionRow> {
  if (follow !== 'dofollow' && follow !== 'nofollow') throw new SubmissionError('bad_action')
  await ensureLinkFollowColumn(db)
  const row = await getSubmission(db, id)
  if (!row) throw new SubmissionError('not_found')
  if (row.paid_at && isPaidPlan(row.plan)) throw new SubmissionError('follow_locked')
  const now = Math.floor(Date.now() / 1000)
  await db
    .prepare('UPDATE submissions SET link_follow = ?, updated_at = ? WHERE id = ?')
    .bind(follow, now, id)
    .run()
  return (await getSubmission(db, id))!
}

export async function submissionStats(db: Db) {
  const total = await db.prepare('SELECT COUNT(*) AS n FROM submissions').first<{ n: number }>()
  const pending = await db
    .prepare("SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending'")
    .first<{ n: number }>()
  const rejected = await db
    .prepare("SELECT COUNT(*) AS n FROM submissions WHERE status = 'rejected'")
    .first<{ n: number }>()
  const awaiting = await db
    .prepare('SELECT COUNT(*) AS n FROM submissions WHERE awaiting_payment = 1')
    .first<{ n: number }>()
  const approved = await db
    .prepare(`SELECT COUNT(*) AS n FROM submissions WHERE ${PUBLIC_SQL}`)
    .first<{ n: number }>()
  return {
    total: Number(total?.n ?? 0),
    pending: Number(pending?.n ?? 0),
    approved: Number(approved?.n ?? 0),
    rejected: Number(rejected?.n ?? 0),
    awaiting_payment: Number(awaiting?.n ?? 0),
  }
}

/* -------------------------------------------------------------------------
   editorial detail — the operator's save path
   ------------------------------------------------------------------------- */

/** Strip markup and bound every field: this copy lands in rendered HTML. */
function editorialText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/<[^>]{0,200}>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/**
 * Normalise a whole `DetailBlock` from an untrusted request.
 *
 * A malformed row drops out instead of failing the save — losing one stray FAQ
 * is better than losing the other twenty fields the operator just typed. The
 * editor sends the whole block, so "clear this section" is expressible.
 */
export function normalizeDetail(raw: unknown): DetailBlock {
  const block = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const lines = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [])
      .map((item) => editorialText(item, 600))
      .filter(Boolean)
      .slice(0, 20)
  const pairs = (value: unknown) =>
    (Array.isArray(value) ? value : [])
      .map((item) => {
        const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return { title: editorialText(entry.title, 200), desc: editorialText(entry.desc, 2000) }
      })
      .filter((item) => item.title || item.desc)
      .slice(0, 20)
  return {
    how_to_use: lines(block.how_to_use),
    features: pairs(block.features),
    use_cases: pairs(block.use_cases),
    pros: lines(block.pros),
    cons: lines(block.cons),
    faqs: (Array.isArray(block.faqs) ? block.faqs : [])
      .map((item) => {
        const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return { q: editorialText(entry.q, 300), a: editorialText(entry.a, 2000) }
      })
      .filter((item) => item.q || item.a)
      .slice(0, 20),
  }
}

/**
 * Screenshots are bare filenames under `/assets/img/screenshots` (what the
 * curated catalogue uses) or absolute http(s) image URLs. Nothing else becomes
 * an `<img src>`: a `javascript:` value or a path traversal must never reach
 * the gallery.
 */
export function normalizeShots(raw: unknown): string[] {
  const out: string[] = []
  for (const value of Array.isArray(raw) ? raw : []) {
    const text = String(value ?? '').trim().slice(0, 300)
    if (!text) continue
    const absolute = /^https?:\/\/\S+$/i.test(text)
    const filename =
      !text.includes('..') &&
      /^[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|gif|avif)$/i.test(text)
    if ((absolute || filename) && !out.includes(text)) out.push(text)
    if (out.length >= 8) break
  }
  return out
}

/**
 * Save only editorial copy. Deliberately does not touch `status`, `reviewed_at`
 * or `awaiting_payment`: writing a description is not an approval, and must not
 * send any of the review/payment emails.
 */
export async function saveSubmissionDetail(
  db: Db,
  id: string,
  fields: { detail_en: DetailBlock; detail_zh: DetailBlock; shots: string[] },
): Promise<SubmissionRow> {
  const row = await getSubmission(db, id)
  if (!row) throw new SubmissionError('not_found')
  const now = Math.floor(Date.now() / 1000)
  await db
    .prepare(
      'UPDATE submissions SET detail_en = ?, detail_zh = ?, shots = ?, updated_at = ? WHERE id = ?',
    )
    .bind(
      JSON.stringify(fields.detail_en),
      JSON.stringify(fields.detail_zh),
      JSON.stringify(fields.shots),
      now,
      id,
    )
    .run()
  return (await getSubmission(db, id))!
}
