<script setup lang="ts">
import { submissionTagError } from '~~/shared/utils/batch2'
/**
 * Ported from `shipany-dir/src/components/directory/SubmitForm.tsx` and its
 * `SubmitFormParts.tsx`.
 *
 * One page, four blocks: the fields on the left with a live preview card on the
 * right, then the two listing tiers, then the submit button, then the FAQ
 * accordion. The source splits the parts into separate components because React
 * needs props passed down; here they are sections of one file, since the state is
 * shared and nothing else renders them.
 *
 * Payload mapping — the source's server function against this build's
 * `POST /api/submit`:
 *
 *   source          this build
 *   ─────────────   ──────────────────────────────────────────────
 *   `categoryId`    `category`, a **slug** (the API validates against slugs)
 *   `tagline`       `short`
 *   `description`   `long`
 *   `plan`          free or boost. Checkout calculates the price on the server.
 *
 * Payment: the source opens a provider picker after a paid submit. This build
 * configures one provider server-side, so `usePayment().pay(id)` goes straight to
 * it. A missing provider does not store an invoice or show a paid success.
 *
 * Guests can paste a URL and draft a listing. Nothing is written until they
 * sign in and save or pay. The draft sits in sessionStorage across the
 * Google redirect.
 */
import { campaignActive, campaignDeadlineShanghai } from '~~/shared/content/campaign'
import { centsLabel } from '~~/shared/content/campaign'
import { bundleActive, LAUNCH_BUNDLE, tiers } from '~~/shared/content/pricing'
import { effectiveQuote } from '~~/shared/utils/pricing-effective'
import { publicProductName } from '~~/shared/utils/public-name'
import { listingFaq, listingOffer } from '~~/shared/utils/listing-offers'
import { faqPageSchema } from '~~/shared/utils/schema'
import { legalLogoUrl } from '~~/shared/utils/logo'
import { parseAppStoreUrl, emptyStoreInfo } from '~~/shared/utils/store-link'
import type { AppPlatform, AppStoreInfo } from '~~/shared/types/app-store'

const isAppListing = ref(false)
const { lang, pick, isZh } = useLang()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const t = useDirectoryCopy()
const { user, ensure } = useSession()

/**
 * Reading the session does not bounce a guest. POST /api/submit still refuses
 * a missing session. Sign-in happens on save or pay, after the draft exists
 * only in the browser.
 */
await ensure()

const DRAFT_KEY = route.path.includes('/apps/submit') ? 'atlas-app-submit-draft' : 'atlas-submit-draft'
const deadline = campaignDeadlineShanghai()
const promoOn = computed(() => campaignActive())

const { categories: liveCategories, tags: liveTags } = useDirectoryMeta()
const payment = await usePayment()
const { data: slots, refresh: refreshSlots } = await useFetch('/api/free-slots')
const badgeLane = ref(true)
const badgeInstall = useTemplateRef('badgeInstall')
const badgeProof = ref('')

/**
 * Plans the form will submit. Standard, Featured and Pro stay in the price
 * table so an old unpaid submission can still be charged, and they are not
 * offered here.
 */
const SELECTABLE_PLANS = ['free', 'boost'] as const

/** A direct visit starts on Boost. Keep an explicit free choice intact. */
const DEFAULT_PLAN = 'boost'

function planFromQuery(raw: unknown): string {
  const value = String(Array.isArray(raw) ? raw[0] ?? '' : raw ?? '').trim().toLowerCase()
  return (SELECTABLE_PLANS as readonly string[]).includes(value) ? value : ''
}

const requestedPlan = ref(planFromQuery(route.query.plan))
/** The plan actually selected in the form — one of `tiers`' ids, free included. */
const plan = ref<string>(requestedPlan.value || DEFAULT_PLAN)
// After sign-in, restore the edited draft instead of re-importing the original URL.
const signInHref = computed(() => {
  const { url, ...query } = route.query
  const next = router.resolve({ path: route.path, query: { ...query, plan: plan.value } }).fullPath
  if (user.value && !user.value.verifiedEmail) return '/auth/google/start?next=' + encodeURIComponent(next)
  return localePath({ path: '/sign-in', query: { next } })
})

/** Homepage empty-category cards link here with `?category=<slug>`. */
function categoryFromQuery(raw: unknown): string {
  const value = String(Array.isArray(raw) ? raw[0] ?? '' : raw ?? '').trim()
  if (!value) return ''
  const known = liveCategories.value.some(
    (entry) => entry.slug === value && entry.status !== 'deleted',
  )
  return known ? value : ''
}

const form = reactive({
  name: '',
  website: '',
  tagline: '',
  category: categoryFromQuery(route.query.category),
  intro: '',
  tags: [] as string[],
  features: '',
  pricingLabel: '',
  pricingUrl: '',
  // Filled by the URL preview only. `submissions` already has both columns;
  // the form never sent them, so an approved listing had no logo and no maker
  // line while a curated one had both.
  logo: '',
  maker: '',
})
const appStores = ref<AppStoreInfo[]>([])
const additionalUrl = ref('')
const existingPath = ref('')
const publicPath = usePublicPath()
const submitting = ref(false)
const drafting = ref(false)
const drafted = ref(false)
const bundleStart = ref('')
// Only an explicit week selection on the homepage can populate this one-shot handoff.
const homeBooking = useState<string>('home-bundle-week', () => '')
watch(plan, value => {
  bundleStart.value = ''
  if (value === 'free') badgeLane.value = true
}, { flush: 'sync' })
const draftUrl = ref('')
const fetchNote = ref('')
const error = ref('')
const savedUnpaid = ref(false)
const unpaidId = ref('')
const done = ref<{ id: string; paid: boolean } | null>(null)
/** A preview icon that 404s falls back to initials instead of a broken image. */
const logoBroken = ref(false)
watch(
  () => form.logo,
  () => {
    logoBroken.value = false
  },
)

type Preview = {
  ok: boolean
  existing?: string
  name?: string
  short?: string
  long?: string
  logo?: string
  maker?: string
  category?: string
  tags?: string[]
}

const unreadPage = computed(() =>
  pick(
    '没能读到那个页面。你仍可以自己填写名称、简介和图标。',
    'We could not read that page. You can still add the name, description, and icon yourself.',
  ),
)

function normalizeUrl(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  return value.includes('://') ? value : `https://${value}`
}

function storeListingName(platform: AppPlatform): string {
  return ({
    ios: 'App Store',
    android: 'Google Play',
    macos: 'Mac App Store',
  })[platform]
}

function storeImportError(code: string): string {
  if (code === 'platform_mismatch') return pick('请把链接粘贴到对应商店的输入框。', 'Paste this link in the matching store field.')
  if (code === 'metadata_unavailable') return pick('商店没有返回完整资料。', 'The store did not return the app details.')
  if (code === 'app_not_found') return pick('没有找到这个应用，请检查链接或地区。', 'We could not find this app. Check the link or store region.')
  if (code === 'rate_limited') return pick('导入次数较多，请稍后再试。', 'Too many imports. Please try again shortly.')
  if (code === 'store_timeout') return pick('商店响应超时，请稍后重试。', 'The store timed out. Please try again shortly.')
  if (code === 'store_unavailable') return pick('暂时无法连接商店，请稍后重试。', 'The store is temporarily unavailable. Please try again shortly.')
  return pick('无法读取这个商店链接，请检查链接是否正确。', 'Could not read this store link. Check that the URL is correct.')
}

let revision = 0
watch([draftUrl, additionalUrl], () => {
  revision++
  existingPath.value = ''
  error.value = ''
  drafting.value = false
}, { flush: 'sync' })

function pasteLink(event: ClipboardEvent, extra = false) {
  const value = event.clipboardData?.getData('text/plain')?.trim()
  if (!value) return
  event.preventDefault()
  if (extra) additionalUrl.value = value
  else draftUrl.value = value
  void draftListing(extra)
}

async function draftListing(extra = false) {
  if (drafting.value) return
  const url = normalizeUrl(extra ? additionalUrl.value : draftUrl.value)
  let target: URL
  try {
    target = new URL(url)
    if (!['http:', 'https:'].includes(target.protocol) || !target.hostname.includes('.') || target.username || target.password) throw Error()
  } catch {
    error.value = t('dir.submit.error_invalid_url')
    return
  }
  const store = ['apps.apple.com', 'itunes.apple.com', 'play.google.com'].includes(target.hostname)
  if (extra && !store) {
    error.value = pick('请粘贴另一个应用商店的详情页。', 'Paste another app store listing.')
    return
  }
  const current = ++revision
  drafting.value = true
  existingPath.value = ''
  error.value = ''
  fetchNote.value = ''
  try {
    if (store) {
      let parsed
      try { parsed = parseAppStoreUrl(url) } catch {
        error.value = pick('请粘贴具体应用的商店链接。', 'Paste the store link for a specific app.')
        return
      }
      let info: AppStoreInfo
      try {
        const result = await $fetch<{ app?: AppStoreInfo; existing?: string }>('/api/app-store/lookup', {
          method: 'POST', body: { url }, retry: 0, timeout: 15_000,
        })
        if (revision !== current) return
        if (result.existing) { existingPath.value = result.existing; return }
        if (!result.app) throw Error()
        info = result.app
      } catch (cause) {
        if (revision !== current) return
        const code = (cause as { data?: { code?: string } }).data?.code
        if (code === 'app_not_found') { error.value = storeImportError(code); return }
        info = emptyStoreInfo(parsed)
        fetchNote.value = pick('商店暂未返回资料，已保留应用链接。请补充缺少的字段。', 'Store details are unavailable. Your app link is saved. Fill in the missing fields.')
      }
      appStores.value = [...appStores.value.filter(row => row.platform !== info.platform), info]
      isAppListing.value = true
      if (!extra) {
        form.website = info.storeUrl
        form.name = publicProductName(info.name)
        form.tagline = info.description.replace(/https?:\/\/\S+/gi, '').slice(0, 200)
        form.intro = info.description
        form.logo = info.icon
        form.maker = info.developer
        form.pricingLabel = info.priceLabel
      } else additionalUrl.value = ''
    } else {
      const preview = await $fetch<Preview>('/api/fetch-meta', { method: 'POST', body: { url }, retry: 0 })
        .catch(() => null)
      if (revision !== current) return
      if (preview?.existing) { existingPath.value = preview.existing; return }
      isAppListing.value = false
      form.website = url
      if (preview?.ok) {
        form.name = publicProductName(preview.name || target.hostname)
        form.tagline = preview.short || ''
        form.intro = preview.long || ''
        form.logo = preview.logo || ''
        if (categoryOptions.value.some(c => c.value === preview.category)) form.category = preview.category!
        const allowed = new Set(liveTags.value.map(tag => tag.name_en))
        form.tags = (preview.tags || []).filter(tag => allowed.has(tag)).slice(0, 4)
      } else fetchNote.value = unreadPage.value
    }
    drafted.value = true
    stashDraft()
  } finally {
    if (revision === current) drafting.value = false
  }
}

function stashDraft() {
  if (!import.meta.client) return
  sessionStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      name: form.name,
      website: form.website,
      tagline: form.tagline,
      category: form.category,
      intro: form.intro,
      tags: form.tags,
      badgeOptOut: !badgeLane.value,
      features: form.features, pricingLabel: form.pricingLabel, pricingUrl: form.pricingUrl,
      logo: form.logo,
      maker: form.maker,
      appStores: appStores.value,
      listingType: isAppListing.value ? 'app' : 'website',
      drafted: drafted.value,
      plan: plan.value,
      bundleStart: bundleStart.value,
      fetchNote: fetchNote.value,
    }),
  )
}

function restoreDraft() {
  if (!import.meta.client) return
  const raw = sessionStorage.getItem(DRAFT_KEY)
  if (!raw) return
  try {
    const data = JSON.parse(raw) as Record<string, unknown>
    form.name = String(data.name || '')
    form.website = String(data.website || '')
    form.tagline = String(data.tagline || '')
    form.category = String(data.category || '')
    form.intro = String(data.intro || '')
    form.tags = Array.isArray(data.tags) ? data.tags.map((tag) => String(tag)) : []
    form.features = String(data.features || '')
    form.pricingLabel = String(data.pricingLabel || '')
    form.pricingUrl = String(data.pricingUrl || '')
    form.logo = String(data.logo || '')
    form.maker = String(data.maker || '')
    appStores.value = Array.isArray(data.appStores) ? data.appStores as AppStoreInfo[] : []
    isAppListing.value = data.listingType === 'app' && appStores.value.length > 0
    const storedPlan = String(data.plan || '')
    if (!requestedPlan.value && (SELECTABLE_PLANS as readonly string[]).includes(storedPlan)) plan.value = storedPlan
    if (plan.value === 'boost' && storedPlan === 'boost' && /^\d{4}-\d{2}-\d{2}$/.test(String(data.bundleStart))) {
      bundleStart.value = String(data.bundleStart)
    }
    badgeLane.value = storedPlan !== 'free' || !data.badgeOptOut
    fetchNote.value = String(data.fetchNote || '')
    draftUrl.value = form.website
    drafted.value = typeof data.drafted === 'boolean' ? data.drafted : true
  } catch {
    sessionStorage.removeItem(DRAFT_KEY)
  }
}

function clearDraft() {
  if (!import.meta.client) return
  sessionStorage.removeItem(DRAFT_KEY)
}

/**
 * Homepage hero pastes a URL here as `?url=…`. Pre-fill the draft box and run
 * the (read-only) fetch once on mount so "paste → launch" is one step. A saved
 * session draft is restored first, but an explicit ?url= wins.
 */
function urlFromQuery(raw: unknown): string {
  const value = String(Array.isArray(raw) ? raw[0] ?? '' : raw ?? '').trim()
  return /^https?:\/\//i.test(value) ? value : ''
}

onMounted(() => {
  restoreDraft()
  const incoming = urlFromQuery(route.query.url)
  if (incoming) reset()
  if (homeBooking.value) {
    if (plan.value === 'boost' && bundleActive()) bundleStart.value = homeBooking.value
    homeBooking.value = ''
  }
  if (!incoming) return
  draftUrl.value = incoming
  void draftListing()
})

const categoryOptions = computed(() =>
  liveCategories.value
    .filter((entry) => entry.status !== 'deleted')
    .map((entry) => ({ value: entry.slug, label: localizeCategory(entry, lang.value).name })),
)

const currentCategoryLabel = computed(
  () => categoryOptions.value.find((option) => option.value === form.category)?.label ?? '',
)

/** The plan the server will store — the id from `tiers`, never a UI label. */
const selectedPlan = computed(() => plan.value)

const planOptions = computed(() => SELECTABLE_PLANS.map(id => listingOffer(id, isZh.value)))
const faq = computed(() => listingFaq(isZh.value))
useHead(() => ({
  script: done.value ? [] : [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify(faqPageSchema(faq.value.map(({ q, a }) => ({ question: q, answer: a })))),
  }],
}))

const requestedTier = computed(
  () => tiers.find((entry) => entry.id === requestedPlan.value) ?? null,
)
const requestedName = computed(() =>
  requestedTier.value ? (isZh.value ? requestedTier.value.name.zh : requestedTier.value.name.en) : '',
)

const selectedTier = computed(() => tiers.find((entry) => entry.id === plan.value) ?? tiers[0]!)
/**
 * What the selected plan costs *today*, not what it lists at.
 *
 * `tier.price` is the regular price — `effectiveQuote` is what the cards print
 * and what checkout actually charges. Reading the raw field put "$39" on the
 * pay button while the card beside it said "$19" and the charge was $19: the
 * one number a buyer checks before paying was the one number that was wrong.
 */
const paidPrice = computed(
  () => bundleStart.value ? centsLabel(LAUNCH_BUNDLE.cents) : planOptions.value.find((entry) => entry.id === plan.value)?.price ?? selectedTier.value.price,
)
const isFreePlan = computed(() => selectedTier.value.amountCents === 0)

/** Preserve the free choice on a reload from the pricing page. */
function clearPlan() {
  requestedPlan.value = 'free'
  plan.value = 'free'
  const query = { ...route.query, plan: 'free' }
  router.replace({ path: route.path, query })
}

/** The source's `mapSubmitError()`: the API's code is translated, never shown raw. */
function mapError(code?: string): string {
  if (code === 'missing_fields' || code === 'Missing required fields')
    return t('dir.submit.error_missing_fields')
  if (code === 'invalid_url' || code === 'Invalid website URL')
    return t('dir.submit.error_invalid_url')
  if (code === 'bad_category' || code === 'invalid_category' || code === 'Invalid category')
    return t('dir.submit.error_invalid_category')
  if (code === 'email_required' || code === 'bad_email')
    return t('dir.submit.error_email_required')
  if (code === 'logo_required') return t('dir.submit.error_logo_required')
  if (code === 'bad_logo') return t('dir.submit.error_bad_logo')
  if (code === 'app_store_required') return pick('至少导入一个应用商店链接。', 'Import at least one app store listing.')
  if (code === 'duplicate_app') return pick('这个应用已有收录或正在审核。', 'This app is already listed or awaiting review.')
  if (code === 'invalid_app_store_data' || code === 'unsupported_store_url' || code === 'platform_mismatch')
    return pick('商店链接或平台信息无效，请重新导入。', 'The store link or platform is invalid. Import it again.')
  if (code === 'tags_required') return pick('至少选一个标签。', 'Pick at least one tag.')
  if (code === 'video_tag_required')
    return pick(
      '视频分类必须包含「视频生成」「视频剪辑」「视频聊天」或「转录」之一。',
      'Video listings must include Video generation, Video editing, Video chat, or Transcripts.',
    )
  if (code === 'plan_retired')
    return pick('这个方案已停售。请选免费或 Boost。', 'That plan is no longer sold. Choose Free or Boost.')
  return t('dir.submit.error_failed')
}

function toggleTag(name: string) {
  const index = form.tags.indexOf(name)
  if (index >= 0) form.tags.splice(index, 1)
  else if (form.tags.length < 4) form.tags.push(name)
}

async function startPayment(id: string) {
  const cents = bundleStart.value ? LAUNCH_BUNDLE.cents : effectiveQuote('listing', plan.value).amountCents
  return payment.pay(id, cents, bundleStart.value || undefined)
}

async function submit() {
  if (submitting.value || drafting.value) return
  if (bundleStart.value && !bundleActive()) {
    error.value = pick('优惠已到期。请移除组合后重新确认金额。', 'Offer ended. Remove the bundle and review the total.')
    return
  }
  if (!form.name.trim() || !form.tagline.trim()) {
    error.value = t('dir.submit.error_missing_fields')
    return
  }
  if (isAppListing.value ? appStores.value.length === 0 : !form.website.trim()) {
    error.value = isAppListing.value
      ? mapError('app_store_required')
      : t('dir.submit.error_invalid_url')
    return
  }
  if (isAppListing.value && !form.intro.trim()) {
    error.value = pick('请填写应用简介。', 'Add a description for your app.')
    return
  }
  if (!isAppListing.value && !form.category) {
    error.value = t('dir.submit.error_invalid_category')
    return
  }
  if (!isAppListing.value) {
    const tagError = submissionTagError(form.category, form.tags)
    if (tagError) {
      error.value = mapError(tagError)
      return
    }
  }
  if (!user.value) {
    stashDraft()
    await navigateTo(signInHref.value)
    return
  }
  if (!user.value.verifiedEmail) {
    stashDraft()
    const { url, ...query } = route.query
    const next = router.resolve({ path: route.path, query: { ...query, plan: plan.value } }).fullPath
    await navigateTo('/auth/google/start?next=' + encodeURIComponent(next), { external: true })
    return
  }
  // The uploader may fill this in, and a preview can arrive from the URL scan.
  // An empty or non-http value is refused here and again by `validate()` so a
  // direct API call cannot skip it.
  if (!form.logo.trim()) {
    error.value = t('dir.submit.error_logo_required')
    return
  }
  if (!legalLogoUrl(form.logo)) {
    error.value = t('dir.submit.error_bad_logo')
    return
  }
  submitting.value = true
  error.value = ''
  try {
    if (isAppListing.value && additionalUrl.value.trim()) {
      await draftListing(true)
      if (additionalUrl.value.trim()) return
    }
    if (isFreePlan.value && badgeLane.value && !await badgeInstall.value?.verify()) {
      error.value = pick('请将徽章发布到官网后重试，或取消勾选以使用普通免费审核。', 'Publish the badge and try again, or uncheck the badge option for standard free review.')
      return
    }
    if (unpaidId.value && !isFreePlan.value) {
      const opened = await startPayment(unpaidId.value)
      if (!opened) {
        savedUnpaid.value = true
        error.value = pick(
          '暂时打不开付款页面，请稍后再试。',
          'Could not open the payment page — try again in a moment.',
        )
        return
      }
      savedUnpaid.value = false
      done.value = { id: unpaidId.value, paid: true }
      return
    }
    const stores = appStores.value.map(store => store.name ? store : {
      ...store, name: form.name.trim(), description: form.intro.trim(), icon: form.logo.trim(),
    })
    const res = await $fetch<{ ok: boolean; id?: string; next?: string }>('/api/submit', {
      method: 'POST',
      body: {
        listing_type: isAppListing.value ? 'app' : 'website',
        app_stores: isAppListing.value ? stores : undefined,
        url: isAppListing.value ? stores[0]?.storeUrl : form.website,
        name: form.name,
        short: form.tagline,
        long: form.intro,
        category: form.category,
        plan: selectedPlan.value,
        email: user.value.email,
        badge_proof: isFreePlan.value && badgeLane.value ? badgeProof.value : undefined,
        locale: isZh.value ? 'zh' : 'en',
        // Filled by the URL preview; the API keeps only tags the catalogue
        // already knows, so an unknown word is dropped rather than invented.
        // logo + maker are what make the published detail page look like a
        // curated listing instead of an empty placeholder card.
        tags: form.tags,
        features: form.features,
        pricing_label: form.pricingLabel,
        pricing_url: form.pricingUrl,
        logo: form.logo,
        maker: form.maker,
      },
    })

    if (!res?.ok || !res.id) throw new Error('submit failed')

    const paid = res.next === 'paid'
    clearDraft()

    // A paid listing is only in the queue once the money lands, so send the
    // submitter to checkout while the intent is fresh. A missing checkout URL
    // is not a completed order and is not an invoice request.
    if (paid) {
      const opened = await startPayment(res.id)
      if (!opened) {
        unpaidId.value = res.id
        savedUnpaid.value = true
        error.value = pick(
          '暂时打不开付款页面，请稍后再试。',
          'Could not open the payment page — try again in a moment.',
        )
        return
      }
    }
    done.value = { id: res.id, paid }
  } catch (err) {
    const data = (err as { data?: { message_zh?: string; message_en?: string; code?: string } })?.data
    const existing = (err as { data?: { existing?: string } }).data?.existing
    if (existing) {
      existingPath.value = existing
      await nextTick()
      document.getElementById('existing-listing')?.scrollIntoView({ block: 'center' })
    }
    if (data?.code?.endsWith('daily_limit')) { stashDraft(); void refreshSlots() }
    error.value =
      (isZh.value ? data?.message_zh : data?.message_en) || mapError(data?.code)
  } finally {
    submitting.value = false
  }
}

function changeLink() {
  const previous = form.website
  const selected = plan.value
  const week = bundleStart.value
  reset()
  plan.value = selected
  bundleStart.value = week
  draftUrl.value = previous
  nextTick(() => document.querySelector<HTMLInputElement>('#draft-url')?.select())
}

function reset() {
  done.value = null
  plan.value = requestedPlan.value || DEFAULT_PLAN
  bundleStart.value = ''
  drafted.value = false
  draftUrl.value = ''
  fetchNote.value = ''
  savedUnpaid.value = false
  unpaidId.value = ''
  clearDraft()
  form.name = ''
  form.website = ''
  form.tagline = ''
  form.category = ''
  form.intro = ''
  form.tags = []
  form.features = ''
  form.pricingLabel = ''
  form.pricingUrl = ''
  badgeLane.value = true
  badgeProof.value = ''
  form.logo = ''
  form.maker = ''
  appStores.value = []
  isAppListing.value = false
  additionalUrl.value = ''
  existingPath.value = ''
  error.value = ''
}
</script>

<template>
  <p v-if="slots && !done" class="mb-4 text-sm" role="status">{{ pick(
    `普通免费名额：今天剩余 ${slots.remaining}/10，每人每天最多 3 款。北京时间零点重置。付费及已验证徽章投稿不限量。`,
    `Standard submissions: ${slots.remaining} of 10 available today, up to 3 per developer. Resets at midnight Beijing time. Paid and verified-badge submissions are unlimited.`,
  ) }}</p>
  <div v-if="!drafted && bundleStart" class="mb-6 max-w-3xl">
    <DirectoryLaunchBundle v-model="bundleStart" />
  </div>
  <p v-if="existingPath" id="existing-listing" role="status" class="mb-4 rounded-lg border bg-card p-4">
    {{ pick('DirTool 已收录这款产品。', 'This product is already listed on DirTool.') }}
    <NuxtLink class="font-semibold text-primary underline" :to="publicPath(existingPath)">{{ pick('查看已有详情页', 'View existing listing') }} →</NuxtLink>
  </p>
  <form v-if="!drafted" class="max-w-xl space-y-3" @submit.prevent="draftListing()">
    <label for="draft-url" class="text-sm leading-none font-medium">{{ pick('产品网址', 'Product URL') }}</label>
    <input
      id="draft-url"
      v-model="draftUrl"
      inputmode="url" @paste="pasteLink($event)"
      type="text"
      required
      placeholder="https://"
      class="h-10 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
    <p class="text-xs text-muted-foreground">{{ pick('可先预览草稿再登录，结账前仍可更改方案。', 'Review your draft before signing in. You’ll confirm your plan before checkout.') }}</p>
    <p v-if="error" class="text-sm text-destructive">{{ error }}</p>
    <button
      type="submit"
      :disabled="drafting"
      class="launch-submit inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-orange-700 px-5 py-2 text-sm font-semibold transition hover:bg-orange-800 disabled:opacity-50"
    >
      {{ drafting ? pick('正在读取网页…', 'Reading the page…') : pick('起草收录', 'Draft listing') }}
    </button>
  </form>

  <div v-else-if="done" class="flex flex-col items-center gap-3 py-10 text-center">
    <Icon name="circle-check" :size="40" class="text-emerald-500" />
    <h2 class="text-lg font-semibold">{{ t('directory.submit_success_title') }}</h2>
    <p class="max-w-md text-sm text-muted-foreground">
      {{
        done.paid
          ? t('directory.submit_success_desc_fast', { name: form.name, days: 30 })
          : t('directory.submit_success_desc_free', { name: form.name })
      }}
    </p>
    <p class="text-sm">
      <NuxtLink class="underline" :to="localePath('/how-it-works')">
        {{ pick('提交之后会发生什么', 'How it works') }}
      </NuxtLink>
    </p>
    <div class="mt-2 flex flex-wrap justify-center gap-2">
      <NuxtLink
        :to="localePath('/settings/submissions')"
        class="inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
      >
        {{ t('directory.submit_view_submissions') }}
      </NuxtLink>
      <button
        type="button"
        class="inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card px-4 text-sm font-medium transition hover:bg-muted"
        @click="reset"
      >
        {{ t('directory.submit_another') }}
      </button>
    </div>
  </div>

  <template v-else>
    <!-- `novalidate`: every rule is enforced in `submit()` so the message is
         ours (bilingual, next to the button) instead of the browser's bubble. -->
    <form novalidate @submit.prevent="submit">
      <div class="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <span class="min-w-0 break-all">{{ form.website }}</span>
        <button type="button" class="shrink-0 underline" @click="changeLink">{{ pick('更换链接', 'Change link') }}</button>
      </div>
      <p v-if="fetchNote" class="mb-6 max-w-2xl text-sm text-muted-foreground">{{ fetchNote }}</p>
      <section v-if="isAppListing" class="mb-8 space-y-3 rounded-xl border border-border bg-card p-4">
        <div>
          <h2 class="text-sm font-semibold">{{ pick('应用商店链接', 'Store listings') }}</h2>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ pick('可添加 iOS、Android、Mac 链接；导入资料后可以检查并修改。至少保留一个商店链接。', 'Add iOS, Android and Mac links. Imported details can be reviewed and edited. Keep at least one store link.') }}
          </p>
        </div>
        <label class="grid gap-2 text-sm">{{ pick('另一个商店链接（可选）', 'Another store link (optional)') }}
          <input v-model="additionalUrl" inputmode="url" placeholder="https://" class="min-w-0 rounded border p-2"
            @paste="pasteLink($event, true)" @keydown.enter.prevent="draftListing(true)">
        </label>
        <button v-if="additionalUrl" type="button" :disabled="drafting" class="underline" @click="draftListing(true)">{{ pick('读取链接', 'Import link') }}</button>
        <div v-if="appStores.length" class="space-y-4 border-t border-border pt-4" aria-live="polite">
          <article v-for="store in appStores" :key="store.platform" class="space-y-3 rounded-lg bg-muted/40 p-3">
            <div class="flex min-w-0 items-start gap-3">
              <img
                v-if="store.icon"
                :src="store.icon"
                :alt="''"
                aria-hidden="true"
                loading="lazy"
                class="size-12 shrink-0 rounded-xl border border-border/60 object-cover"
              >
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 class="truncate text-sm font-semibold">{{ store.name || form.name || pick('手动填写', 'Manual entry') }}</h3>
                  <span class="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                    {{ storeListingName(store.platform) }}
                  </span>
                </div>
                <p v-if="store.developer" class="mt-1 text-xs text-muted-foreground">{{ store.developer }}</p>
                <p v-if="store.rating !== null" class="mt-1 text-xs text-muted-foreground">
                  {{ pick('商店评分', 'Store rating') }}：{{ store.rating }}<span v-if="store.ratingCount">（{{ store.ratingCount.toLocaleString() }}）</span>
                </p>
              </div>
            </div>
            <dl class="grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-4">
              <div v-if="store.category">
                <dt class="text-muted-foreground">{{ pick('分类', 'Category') }}</dt>
                <dd class="mt-0.5 font-medium">{{ store.category }}</dd>
              </div>
              <div v-if="store.version">
                <dt class="text-muted-foreground">{{ pick('版本', 'Version') }}</dt>
                <dd class="mt-0.5 font-medium">{{ store.version }}</dd>
              </div>
              <div v-if="store.priceLabel">
                <dt class="text-muted-foreground">{{ pick('价格', 'Price') }}</dt>
                <dd class="mt-0.5 font-medium">{{ store.priceLabel }}</dd>
              </div>
              <div v-if="store.updatedAt">
                <dt class="text-muted-foreground">{{ pick('更新日期', 'Updated') }}</dt>
                <dd class="mt-0.5 font-medium">{{ store.updatedAt }}</dd>
              </div>
            </dl>
            <p v-if="store.description" class="line-clamp-3 text-xs leading-5 text-muted-foreground">{{ store.description }}</p>
            <div v-if="store.screenshots.length" class="scrollbar-none flex gap-2 overflow-x-auto pb-1">
              <img
                v-for="(screenshot, index) in store.screenshots.slice(0, 5)"
                :key="screenshot"
                :src="screenshot"
                :alt="pick(`${store.name} 应用截图 ${index + 1}`, `${store.name} screenshot ${index + 1}`)"
                loading="lazy"
                class="h-28 max-w-[44%] shrink-0 rounded-md border border-border bg-background object-contain"
              >
            </div>
          </article>
        </div>
      </section>
      <section class="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(240px,32%)] lg:gap-8">
        <div class="space-y-5">
          <div class="space-y-2">
            <label for="tool-name" class="text-sm leading-none font-medium">
              {{ t('dir.submit.field_name') }}
            </label>
            <input
              id="tool-name"
              v-model="form.name"
              type="text"
              required
              :placeholder="t('dir.submit.field_name_ph')"
              class="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
          </div>

          <div class="space-y-2">
            <label for="tool-tagline" class="text-sm leading-none font-medium">
              {{ t('dir.submit.field_tagline') }}
            </label>
            <input
              id="tool-tagline"
              v-model="form.tagline"
              type="text"
              maxlength="200"
              :placeholder="t('dir.submit.field_tagline_ph')"
              class="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
          </div>

          <template v-if="!isAppListing">
          <div class="space-y-2">
            <label for="tool-category" class="text-sm leading-none font-medium">
              {{ t('dir.submit.field_category') }}
              <span class="text-destructive" aria-hidden="true">*</span>
            </label>
            <UiSelect v-model="form.category" required>
              <UiSelectTrigger
                id="tool-category"
                size="sm"
                class="h-8 w-full"
                :class="form.category ? '' : 'border-destructive/50'"
                :aria-invalid="!form.category"
                :aria-label="t('dir.submit.field_category')"
              >
                <UiSelectValue
                  :text="currentCategoryLabel"
                  :placeholder="t('dir.submit.field_category_ph')"
                />
              </UiSelectTrigger>
              <UiSelectContent>
                <UiSelectItem
                  v-for="option in categoryOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </UiSelectItem>
              </UiSelectContent>
            </UiSelect>
          </div>

          <fieldset class="space-y-2">
            <legend class="text-sm leading-none font-medium">
              {{ pick('标签', 'Tags') }}
              <span class="text-destructive" aria-hidden="true">*</span>
            </legend>
            <p v-if="form.category === 'video'" class="text-xs text-muted-foreground">
              {{
                pick(
                  '视频分类必须包含「视频生成」「视频剪辑」「视频聊天」或「转录」之一。',
                  'Video listings must include Video generation, Video editing, Video chat, or Transcripts.',
                )
              }}
            </p>
            <div class="flex flex-wrap gap-2">
              <label
                v-for="tag in liveTags"
                :key="tag.slug"
                class="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs"
              >
                <input
                  type="checkbox"
                  :checked="form.tags.includes(tag.name_en)"
                  @change="toggleTag(tag.name_en)"
                >
                {{ localizeTag(tag, lang).name }}
              </label>
            </div>
          </fieldset>
          </template>

          <div v-if="!isAppListing" class="space-y-2">
            <label for="tool-features" class="text-sm leading-none font-medium">
              {{ pick('功能要点（可选，一行一条）', 'Features (optional, one per line)') }}
            </label>
            <textarea
              id="tool-features"
              v-model="form.features"
              rows="3"
              class="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm"
            />
          </div>

          <div v-if="!isAppListing" class="space-y-2">
            <label for="tool-price" class="text-sm leading-none font-medium">
              {{ pick('公开价格（可选）', 'Public price (optional)') }}
            </label>
            <input
              id="tool-price"
              v-model="form.pricingLabel"
              type="text"
              maxlength="80"
              class="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm"
            >
          </div>

          <div v-if="!isAppListing" class="space-y-2">
            <label for="tool-price-url" class="text-sm leading-none font-medium">
              {{ pick('定价页网址（可选）', 'Pricing page URL (optional)') }}
            </label>
            <input
              id="tool-price-url"
              v-model="form.pricingUrl"
              type="url"
              placeholder="https://"
              class="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm"
            >
          </div>

          <div class="space-y-2">
            <label for="tool-intro" class="text-sm leading-none font-medium">
              {{ t('dir.submit.field_intro') }}
            </label>
            <textarea
              id="tool-intro"
              v-model="form.intro"
              rows="6"
              :placeholder="t('dir.submit.field_intro_ph')"
              class="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          <div class="space-y-2">
            <!-- Uploaded from the browser, not pasted as a URL: the person
                 submitting a product has the icon on their disk, and asking
                 them to host it somewhere first is the kind of step that ends
                 a paid submission. `DirectoryImageField` is the same uploader
                 the admin form uses, so both write the same kind of value. -->
            <DirectoryImageField
              v-if="user"
              :label="pick('图标（必填）', 'Icon (required)')"
              :value="form.logo"
              :max-size-m-b="2"
              @change="form.logo = $event"
            />
            <div v-else-if="isAppListing && form.logo" class="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <img :src="form.logo" alt="" aria-hidden="true" loading="lazy" class="size-10 shrink-0 rounded-lg object-cover">
              <p class="text-xs leading-5 text-muted-foreground">
                {{ pick('应用图标已从商店导入；提交时登录即可，无需重复上传。', 'The app icon came from the store. Sign in when submitting; no need to upload it again.') }}
              </p>
            </div>
            <template v-else>
              <UiLabel>{{ pick('图标（必填）', 'Icon (required)') }}</UiLabel>
              <NuxtLink
                :to="signInHref"
                @click="stashDraft"
                class="inline-flex h-9 items-center justify-center rounded-full border border-border bg-card px-4 text-sm font-medium transition hover:bg-muted"
              >
                {{ pick('用 Google 登录后上传图标', 'Sign in with Google to upload an icon') }}
              </NuxtLink>
            </template>
            <p class="text-xs text-muted-foreground">{{ t('dir.submit.field_logo_hint') }}</p>
          </div>

          <div class="space-y-2">
            <p class="text-sm font-medium">{{ pick('投稿联系邮箱', 'Submission email') }}</p>
            <p class="break-all text-sm">{{ user?.verifiedEmail ? user.email : pick('登录后使用已验证的 Google 邮箱接收回执。', 'Sign in to use your verified Google email for receipts.') }}</p>
          </div>
        </div>

        <div class="space-y-6">
          <div>
            <h2 class="mb-4 text-lg font-semibold">{{ t('dir.submit.preview_title') }}</h2>
            <div class="pointer-events-none" aria-hidden="true">
              <div class="group relative flex flex-col rounded-xl border border-border bg-card p-4 transition">
                <div class="flex items-start gap-3">
                  <div class="size-11 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-secondary/50">
                    <!-- The square icon the preview endpoint found. A 404 (a
                         guessed /favicon.ico) falls back to initials. -->
                    <img
                      v-if="form.logo && !logoBroken"
                      :src="form.logo"
                      alt=""
                      class="size-full object-cover"
                      @error="logoBroken = true"
                    >
                    <div
                      v-else
                      class="grid size-full place-items-center bg-gradient-to-br from-primary/15 to-primary/5 text-primary"
                    >
                      <span class="text-sm font-semibold">
                        {{ form.name ? form.name.slice(0, 2).toUpperCase() : 'EG' }}
                      </span>
                    </div>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <h3 class="min-w-0 truncate text-[15px] leading-tight font-semibold">
                        <span class="after:absolute after:inset-0 after:rounded-xl">
                          {{ form.name || t('dir.submit.field_name_ph') }}
                        </span>
                      </h3>
                    </div>
                    <p class="mt-1 line-clamp-2 min-h-10 text-[13px] leading-5 text-muted-foreground">
                      {{ form.tagline || t('dir.submit.field_tagline_ph') }}
                    </p>
                  </div>
                </div>
                <div class="mt-3 flex items-center gap-2" />
              </div>
            </div>
          </div>

          <div class="rounded-2xl border border-border p-5">
            <h3 class="mb-3 text-sm font-semibold">{{ t('dir.submit.how_it_works') }}</h3>
            <ol class="space-y-2.5">
              <li
                v-for="(key, index) in SUBMIT_STEP_KEYS"
                :key="key"
                class="flex items-start gap-2.5 text-sm"
              >
                <span
                  class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary"
                >
                  {{ index + 1 }}
                </span>
                <span class="leading-relaxed text-muted-foreground">{{ t(key) }}</span>
              </li>
            </ol>
            <p class="mt-4 flex items-start gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
              <Icon name="crown" :size="14" class="mt-0.5 shrink-0 text-amber-500" />
              <span>{{ t('dir.submit.premium_skips_queue') }}</span>
            </p>
          </div>
        </div>
      </section>

      <section class="mt-10">
        <h2 class="mb-2 text-lg font-semibold">{{ pick('何时上线？', 'When should your listing go live?') }}</h2>
        <div
          v-if="requestedTier && plan === requestedPlan && !isFreePlan && !bundleStart"
          class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"
        >
          <span>{{ t('dir.submit.plan_from_pricing', { name: requestedName, price: paidPrice }) }}</span>
          <button
            type="button"
            class="cursor-pointer text-xs underline underline-offset-2"
            @click="clearPlan"
          >
            {{ pick('改为免费审核', 'Switch to free review') }}
          </button>
        </div>
        <DirectoryListingChoices v-model="plan" :options="planOptions" />
        <div v-if="isFreePlan" class="mt-3">
          <label class="flex items-start gap-2"><input v-model="badgeLane" type="checkbox" class="mt-1">
            {{ pick('使用官网徽章，免费优先审核', 'Use a website badge for free priority review') }}
          </label>
          <NuxtLink v-if="badgeLane && !user?.verifiedEmail" :to="signInHref" :external="!!user" class="mt-2 inline-block underline" @click="stashDraft">
            {{ pick('登录以安装徽章', 'Sign in to install your badge') }}
          </NuxtLink>
          <DirectoryListingBadgeInstall v-if="badgeLane" ref="badgeInstall" v-model="badgeProof"
            :product="isAppListing ? appStores[0]?.storeUrl || '' : form.website" :authenticated="!!user?.verifiedEmail" :app="isAppListing" />
        </div>
        <DirectoryLaunchBundle v-if="plan === 'boost'" v-model="bundleStart" />
        <p v-if="promoOn" class="mt-3 text-xs text-muted-foreground">
          {{ pick(`黑五优惠截止 ${deadline} Asia/Shanghai。`, `Black Friday pricing ends ${deadline} Asia/Shanghai.`) }}
        </p>
      </section>

      <p class="mt-4 text-sm text-muted-foreground" role="status">
        {{ isFreePlan
          ? pick('免费提交，人工审核通过后上线。', 'No charge. Your listing goes live after approval.')
          : pick(`一次性支付 ${paidPrice}，付款成功立即上线。不会自动续费。`, `Pay ${paidPrice} once. Go live as soon as payment is confirmed. No renewal.`) }}
      </p>
      <p v-if="error" class="mt-4 text-sm text-destructive">
        {{ error }}
        <NuxtLink v-if="savedUnpaid" class="ml-2 underline" :to="localePath('/settings/submissions')">
          {{ t('directory.submit_view_submissions') }}
        </NuxtLink>
      </p>

      <button
        type="submit"
        :disabled="submitting || drafting"
        class="launch-submit mt-6 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-orange-700 px-6 py-2 text-sm font-semibold transition hover:bg-orange-800 disabled:pointer-events-none disabled:opacity-50 sm:w-auto"
      >
        {{
          submitting
            ? t('common.pricing.processing')
            : !user
              ? isFreePlan
                ? pick('用 Google 登录以保存这份草稿', 'Sign in with Google to save this draft')
                : pick(`用 Google 登录后付款 · ${paidPrice}`, `Sign in with Google to pay ${paidPrice}`)
              : isFreePlan
                ? badgeLane ? pick('验证徽章并提交', 'Verify badge and submit') : t('dir.submit.btn_review')
                : t('dir.submit.btn_pay', { price: paidPrice })
        }}
      </button>
    </form>

  </template>

  <section v-if="!drafted && !done" class="mt-10 max-w-5xl">
    <h2 class="mb-2 text-xl font-semibold">{{ pick('选择收录方案', 'Choose Your Listing Plan') }}</h2>
    <p class="mb-5 text-sm text-muted-foreground">
      {{ pick('最多只需一次付款，无订阅。提交前随时可以更改方案。', 'No subscription. You can change your selection before submitting.') }}
    </p>
    <DirectoryListingChoices v-model="plan" :options="planOptions" />
  </section>

  <section v-if="!done" class="mt-12 max-w-5xl pb-4">
    <h2 class="mb-4 text-xl font-semibold">{{ t('dir.submit.faq_title') }}</h2>
    <details v-for="item in faq" :key="item.q" class="border-t border-border">
      <summary class="cursor-pointer py-4 text-sm font-semibold">{{ item.q }}</summary>
      <p class="max-w-3xl pb-4 text-sm leading-relaxed text-muted-foreground">{{ item.a }}</p>
    </details>
  </section>
</template>

<style scoped>
button.launch-submit { color: #fff; }
</style>
