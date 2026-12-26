<script setup lang="ts">
import { submissionTagError } from '~~/shared/utils/batch2'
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
const step = ref(1)
const steps = computed(() => isZh.value ? ['产品链接','产品详情','媒体与定价','开发者与提交'] : ['Product link','Product details','Media & pricing','Maker & submission'])
const shots = ref<string[]>([])
const publisher = reactive({ stage:'', role:'', social:'', companySocial:'', linkedIn:'', openSource:'', sponsorship:'', related:'', deal:'', coupon:'', platformUrl:'' })
const relatedQuery = ref('')
const matches = ref<{slug:string;name:string}[]>([])
watch(relatedQuery, (query, _, cleanup) => {
  matches.value = []
  if (query.trim().length < 2 || publisher.related) return
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try { matches.value = await $fetch('/api/directory/related',{ query:{q:query},signal:controller.signal }) } catch { /* optional */ }
  },300)
  cleanup(() => { clearTimeout(timer); controller.abort() })
})
function move(target:number) {
  error.value = ''
  step.value = target
  stashDraft()
  nextTick(() => document.getElementById('submission-steps')?.scrollIntoView({block:'start'}))
}
function nextStep() {
  error.value = ''
  if (step.value === 2) {
    const tagError = !isAppListing.value && submissionTagError(form.category,form.tags)
    if (!form.name.trim() || !form.tagline.trim() || (isAppListing.value && !form.intro.trim())) error.value = t('dir.submit.error_missing_fields')
    else if (!isAppListing.value && !form.category) error.value = t('dir.submit.error_invalid_category')
    else if (tagError) error.value = mapError(tagError)
  }
  if (step.value === 3 && !legalLogoUrl(form.logo)) error.value = t('dir.submit.error_logo_required')
  if (!error.value) move(step.value+1)
}
const checklist = computed(() => [
  [pick('产品链接','Product link'), !!form.website],
  [pick('名称与简介','Name and tagline'), !!form.name.trim() && !!form.tagline.trim()],
  [pick('分类与标签','Category and tags'), isAppListing.value || !!form.category && !submissionTagError(form.category,form.tags)],
  [pick('产品图标','Product icon'), !!legalLogoUrl(form.logo)],
  [pick('详细介绍','Description'), !!form.intro.trim()],
  [pick('产品图片','Product image'), !!shots.value.length],
  [pick('开发者信息','Maker details'), !!form.maker.trim()],
] as [string,boolean][])
const completion = computed(() => Math.round(100*checklist.value.filter(([,ok]) => ok).length/checklist.value.length))

/**
 * Plans the form will submit. Standard, Featured and Pro stay in the price
 * table so an old unpaid submission can still be charged, and they are not
 * offered here.
 */
const SELECTABLE_PLANS = ['free', 'boost'] as const

/** Respect plan links. Direct submissions start with the free badge lane. */
const DEFAULT_PLAN = 'free'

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
const done = ref<{ id: string; paid: boolean; badgePending?: boolean; created?: number } | null>(null)
/** A preview icon that 404s falls back to initials instead of a broken image. */


type Preview = {
  ok: boolean
  existing?: string
  name?: string
  short?: string
  long?: string
  image?: string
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
  if (!extra && drafted.value) {
    if (url === form.website || url === normalizeUrl(form.website)) { move(2); return }
    const chosenPlan = plan.value
    reset()
    plan.value = chosenPlan
    draftUrl.value = url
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
        shots.value = info.screenshots.slice(0,8)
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
        shots.value = preview.image ? [preview.image] : []
        form.logo = preview.logo || ''
        if (categoryOptions.value.some(c => c.value === preview.category)) form.category = preview.category!
        const allowed = new Set(liveTags.value.map(tag => tag.name_en))
        form.tags = (preview.tags || []).filter(tag => allowed.has(tag)).slice(0, 4)
      } else fetchNote.value = unreadPage.value
    }
    drafted.value = true
    if (!extra) step.value = 2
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
      step: step.value, shots: shots.value, publisher, relatedQuery: relatedQuery.value,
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
    step.value = [2,3,4].includes(Number(data.step)) ? Number(data.step) : 2
    shots.value = Array.isArray(data.shots) ? data.shots.slice(0,8).map(String) : []
    if (typeof data.publisher === 'object' && data.publisher) Object.assign(publisher,data.publisher)
    relatedQuery.value = String(data.relatedQuery || '')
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
    if (bundleActive()) { plan.value = 'boost'; bundleStart.value = homeBooking.value }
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
const faq = computed(() => [
  {q:pick('什么时候安装官网徽章？','When do I install the badge?'),
   a:pick('投稿成功后即可复制代码，7 天内把它发布到产品官网。你可在“我的投稿”查看安装页和验证状态。','Copy your personal code after submission and publish it on your website within seven days. My submissions shows the installation page and verification status.')},
  ...listingFaq(isZh.value),
])
useHead(() => ({
  script: done.value ? [] : [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify(faqPageSchema(faq.value.map(({ q, a }) => ({ question: q, answer: a })))),
  }],
}))

const mediaFields = computed(() => [
  { key:'deal',label:pick('优惠内容（选填）','Offer (optional)') },{ key:'coupon',label:pick('优惠码','Coupon code') },
  { key:'platformUrl',label:pick('其他下载或商店链接','Additional download or store URL') },
] as const)
const founderFields = computed(() => [
  { key:'role',label:pick('职位','Role') },{ key:'social',label:pick('开发者 X 账号','Maker X handle') },
  { key:'linkedIn',label:pick('开发者 LinkedIn','Maker LinkedIn') },{ key:'companySocial',label:pick('产品 X 账号','Product X handle') },
] as const)
const selectedLane = computed({
  get: () => plan.value !== 'free' ? 'paid' : badgeLane.value ? 'badge' : 'standard',
  set: (lane:string) => { plan.value = lane === 'paid' ? 'boost' : 'free'; badgeLane.value = lane === 'badge' },
})
const lanes = computed(() => [
  { id:'standard',name:pick('普通免费审核','Standard free review'),description:pick('进入人工审核队列，每天开放 10 个普通名额。','Join the manual review queue. Ten standard places open each day.') },
  { id:'badge',name:pick('徽章加速 · 免费推荐','Badge priority · Recommended'),description:pick('先提交，7 天内安装官网徽章。验证后优先审核，逾期未验证将关闭申请。上线后请保留徽章，连续缺失 72 小时后链接改为 nofollow。','Submit now and install the badge within seven days. Verification unlocks priority review. Unverified requests expire. Keep the badge after launch: after 72 hours of confirmed absence the listing link becomes nofollow.') },
  { id:'paid',name:pick('付费直接发布','Instant publishing')+' · '+effectiveQuote('listing','boost').priceLabel,description:pick('Waffo 确认一次性付款后自动发布，无需安装徽章。','Publish automatically after Waffo confirms your one-time payment. No badge required.') },
])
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
    const res = await $fetch<{ ok: boolean; id?: string; next?: string; badgePending?: boolean; created_at?: number }>('/api/submit', {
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
        badge_requested: isFreePlan.value && badgeLane.value,
        shots: shots.value, publisher,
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
    done.value = { id: res.id, paid, badgePending: res.badgePending, created: res.created_at }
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
  step.value = 1
  shots.value = []
  for (const key of Object.keys(publisher) as (keyof typeof publisher)[]) publisher[key] = ''
  relatedQuery.value = ''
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
  <ol v-if="!done" id="submission-steps" aria-label="Submission progress" class="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
    <li v-for="(label,index) in steps" :key="label" :aria-current="step === index+1 ? 'step' : undefined" class="rounded-lg border px-3 py-2 text-sm" :class="step === index+1 ? 'border-primary text-primary font-semibold' : 'text-muted-foreground'">
      {{ index + 1 }} · {{ label }}
    </li>
  </ol>
  <p v-if="slots && !done" class="mb-4 text-sm" role="status">{{ pick(
    `普通免费名额：今天剩余 ${slots.remaining}/10，每人每天最多 3 款。北京时间零点重置。徽章加速和付费投稿另行受理。`,
    `Standard submissions: ${slots.remaining} of 10 available today, up to 3 per developer. Resets at midnight Beijing time. Badge and paid submissions have no daily cap.`,
  ) }}</p>
  <div v-if="!drafted && bundleStart" class="mb-6 max-w-3xl">
    <DirectoryLaunchBundle v-model="bundleStart" />
  </div>
  <p v-if="existingPath" id="existing-listing" role="status" class="mb-4 rounded-lg border bg-card p-4">
    {{ pick('DirTool 已收录这款产品。', 'This product is already listed on DirTool.') }}
    <NuxtLink class="font-semibold text-primary underline" :to="publicPath(existingPath)">{{ pick('查看已有详情页', 'View existing listing') }} →</NuxtLink>
  </p>
  <form v-if="(!drafted || step === 1) && !done" class="max-w-xl space-y-3" @submit.prevent="draftListing()">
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
      {{ drafting ? pick('正在读取网页…', 'Reading the page…') : pick('检查产品链接', 'Check product link') }}
    </button>
  </form>

  <div v-else-if="done" class="flex flex-col items-center gap-3 py-10 text-center">
    <Icon name="circle-check" :size="40" class="text-emerald-500" />
    <h2 class="text-lg font-semibold">{{ t('directory.submit_success_title') }}</h2>
    <DirectoryListingBadgeInstall v-if="done.badgePending" :submission-id="done.id" :initial-page="isAppListing ? '' : form.website" :deadline="(done.created || Math.floor(Date.now()/1000)) + 604800" />
    <p v-else class="max-w-md text-sm text-muted-foreground">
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
    <form novalidate @submit.prevent="step < 4 ? nextStep() : submit()">
      <div class="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <span class="min-w-0 break-all">{{ form.website }}</span>
        <button type="button" class="shrink-0 underline" @click="move(1)">{{ pick('更换链接', 'Change link') }}</button>
      </div>
      <p v-if="fetchNote" class="mb-6 max-w-2xl text-sm text-muted-foreground">{{ fetchNote }}</p>
      <section v-if="isAppListing && step === 3" class="mb-8 space-y-3 rounded-xl border border-border bg-card p-4">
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
        <div class="min-w-0 space-y-5">
          <h2 class="text-xl font-semibold">{{ steps[step-1] }}</h2>
          <template v-if="step === 2">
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

          <label class="grid gap-1">{{ pick('产品阶段（选填）','Product stage (optional)') }}
            <select v-model="publisher.stage" class="rounded border p-2"><option value="">—</option><option>Beta</option><option>Launched</option><option>Growing</option></select>
          </label>
          </template>
          <template v-if="step === 3">
          <label class="grid gap-1 text-sm">{{ pick('产品定价模式','Pricing model') }}
            <select :value="form.pricingLabel" class="rounded border p-2" @change="form.pricingLabel = ($event.target as HTMLSelectElement).value">
              <option :value="form.pricingLabel">{{ form.pricingLabel || '—' }}</option>
              <option v-for="v in ['Free','Freemium','Free trial','Paid']" :key="v">{{ v }}</option>
            </select>
          </label>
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
            <div v-else-if="form.logo" class="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <img :src="form.logo" alt="" aria-hidden="true" loading="lazy" class="size-10 shrink-0 rounded-lg object-cover">
              <p class="text-xs leading-5 text-muted-foreground">
                {{ pick('产品图标已导入；提交时登录即可，无需重复上传。', 'The product icon was imported. Sign in when submitting; no need to upload it again.') }}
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

          <label class="grid gap-1 text-sm">{{ pick('产品截图或预览图（每行一个网址）','Screenshots or preview images (one URL per line)') }}
            <textarea :value="shots.join('\n')" rows="2" class="rounded border p-2" @change="shots = ($event.target as HTMLTextAreaElement).value.split(/\s+/).filter(Boolean).slice(0,8)" />
          </label>
          <DirectoryImageField v-if="user && shots.length < 8" :key="shots.length" :label="pick('上传产品图片','Upload product image')" value="" @change="url => { if (url) shots.push(url) }" />
          <div v-if="shots.length" class="flex flex-wrap gap-2"><img v-for="src in shots" :key="src" :src="src" alt="" class="h-16 max-w-32 rounded object-contain"></div>
          <label v-for="field in mediaFields" :key="field.key" class="grid gap-1 text-sm">{{ field.label }}
            <input v-model="publisher[field.key]" class="rounded border p-2" maxlength="300">
          </label>
          </template>
          <template v-if="step === 4">
          <label class="grid gap-1 text-sm">{{ pick('开发者姓名（选填）','Maker name (optional)') }}
            <input v-model="form.maker" maxlength="60" class="rounded border p-2">
          </label>
          <label v-for="field in founderFields" :key="field.key" class="grid gap-1 text-sm">{{ field.label }}
            <input v-model="publisher[field.key]" class="rounded border p-2" maxlength="300">
          </label>
          <label class="flex gap-2"><input v-model="publisher.openSource" type="checkbox" true-value="yes" false-value="">{{ pick('开源项目','Open-source project') }}</label>
          <label class="grid gap-1 text-sm">{{ pick('同类产品（从 DirTool 已收录产品中选择）','Related product from the DirTool directory') }}
            <input v-model="relatedQuery" @input="publisher.related = ''" class="rounded border p-2" :placeholder="pick('搜索产品名称','Search by product name')">
          </label>
          <button v-for="match in matches" :key="match.slug" type="button" class="mr-2 rounded border px-3 py-1" @click="publisher.related = match.slug; relatedQuery = match.name; matches = []">{{ match.name }}</button>
          <label class="grid gap-1 text-sm">{{ pick('是否接受标注的赞助合作（选填）','Open to disclosed sponsorships? (optional)') }}
            <select v-model="publisher.sponsorship" class="rounded border p-2"><option value="">—</option><option value="yes">{{ pick('接受','Yes') }}</option><option value="no">{{ pick('不接受','No') }}</option></select>
          </label>
          <div class="space-y-2">
            <p class="text-sm font-medium">{{ pick('投稿联系邮箱', 'Submission email') }}</p>
            <p class="break-all text-sm">{{ user?.verifiedEmail ? user.email : pick('登录后使用已验证的 Google 邮箱接收回执。', 'Sign in to use your verified Google email for receipts.') }}</p>
          </div>
          </template>
        </div>

        <aside class="self-start rounded-xl border bg-card p-4 lg:sticky lg:top-8">
          <h2 class="font-semibold">{{ pick('发布清单','Submission checklist') }} · {{ completion }}%</h2>
          <progress class="my-2 w-full accent-orange-700" :value="completion" max="100" aria-label="Completion" />
          <ul class="space-y-1 text-sm"><li v-for="([label,ready],index) in checklist" :key="label" class="flex justify-between gap-2">
            <span>{{ label }}{{ index >= 4 ? pick('（推荐）',' (recommended)') : '' }}</span><span>{{ ready ? '✓' : '—' }}</span>
          </li></ul>
        </aside>
      </section>

      <section v-if="step === 4" class="mt-8">
        <h2 class="mb-3 text-lg font-semibold">{{ pick('选择审核方式','Choose a review option') }}</h2>
        <fieldset class="grid gap-3"><legend class="sr-only">{{ pick('审核方式','Review options') }}</legend>
          <label v-for="lane in lanes" :key="lane.id" class="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-4" :class="selectedLane === lane.id ? 'border-primary ring-1 ring-primary' : ''">
            <input type="radio" name="review-lane" :value="lane.id" v-model="selectedLane" class="mt-1">
            <span><strong>{{ lane.name }}</strong><small class="mt-1 block leading-relaxed">{{ lane.description }}</small></span>
          </label>
        </fieldset>
        <DirectoryLaunchBundle v-if="plan === 'boost'" v-model="bundleStart" />
        <p v-if="promoOn" class="mt-3 text-xs text-muted-foreground">
          {{ pick(`黑五优惠截止 ${deadline} Asia/Shanghai。`, `Black Friday pricing ends ${deadline} Asia/Shanghai.`) }}
        </p>
      </section>

      <p v-if="step === 4" class="mt-4 text-sm text-muted-foreground" role="status">
        {{ isFreePlan
          ? badgeLane ? pick('提交后即可复制专属徽章代码。','Your personal badge code will be ready immediately after submission.')
          : slots?.remaining === 0 ? pick('今天的普通名额已满，北京时间零点重新开放。','Standard places are full for today. They reopen at midnight Beijing time.')
          : pick('免费提交，人工审核通过后上线。', 'No charge. Your listing goes live after approval.')
          : pick(`一次性支付 ${paidPrice}，付款成功立即上线。不会自动续费。`, `Pay ${paidPrice} once. Go live as soon as payment is confirmed. No renewal.`) }}
      </p>
      <p v-if="error" class="mt-4 text-sm text-destructive">
        {{ error }}
        <NuxtLink v-if="savedUnpaid" class="ml-2 underline" :to="localePath('/settings/submissions')">
          {{ t('directory.submit_view_submissions') }}
        </NuxtLink>
      </p>

      <button type="button" class="mr-4 mt-6 rounded-full border px-5 py-2" @click="move(step-1)">{{ pick('上一步','Back') }}</button>
      <button v-if="step < 4" type="submit" class="rounded-full bg-primary px-5 py-2 text-primary-foreground">{{ pick('下一步','Continue') }} →</button>
      <button v-else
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
                ? t('dir.submit.btn_review')
                : t('dir.submit.btn_pay', { price: paidPrice })
        }}
      </button>
    </form>

  </template>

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
