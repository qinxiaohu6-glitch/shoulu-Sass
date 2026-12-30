<script setup lang="ts">
import { ArrowRight, Check, ChevronDown, ChevronLeft, Link2 } from 'lucide-vue-next'
import { recordMetric } from '~/utils/recordMetric'
import { submissionStages } from '~~/shared/utils/metrics'
import { submissionTagError } from '~~/shared/utils/batch2'
import { campaignActive, campaignDeadlineShanghai } from '~~/shared/content/campaign'
import { centsLabel } from '~~/shared/content/campaign'
import { bundleActive, LAUNCH_BUNDLE, tiers } from '~~/shared/content/pricing'
import { effectiveQuote } from '~~/shared/utils/pricing-effective'
import { publicProductName } from '~~/shared/utils/public-name'
import { listingFaq, listingOffer } from '~~/shared/utils/listing-offers'
import { faqPageSchema } from '~~/shared/utils/schema'
import { SHORT_MIN, NAME_MIN } from '~~/shared/utils/submit-limits'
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
const receiptVerified = ref(false)
const badgeLane = ref(true)
const step = ref(1)
const checklistOpen = ref(true)
const steps = computed(() => isZh.value ? ['网站','产品详情','媒体与定价','创始人与竞品'] : ['Product link','Product details','Media & pricing','Founder & competitors'])
const shots = ref<string[]>([])
const shotUrl = ref('')
function addShot() {
  if (!shotUrl.value) return
  if (!/^https?:\/\/\S+$/i.test(shotUrl.value) || shots.value.length >= 8 || shotUrl.value.length > 300) {
    error.value = pick('请输入有效图片网址，最多 8 张。','Enter a valid image URL. Maximum eight images.')
    return
  }
  if (!shots.value.includes(shotUrl.value)) shots.value.push(shotUrl.value)
  shotUrl.value = ''
  error.value = ''
}
const publisher = reactive({ stage:'', role:'', social:'', companySocial:'', linkedIn:'', openSource:'', sponsorship:'no', related:'', deal:'', coupon:'', platformUrl:'' })
const downloadLinks = ref<string[]>([''])
function addDownload() {
  if (downloadLinks.value.length < 5) downloadLinks.value.push('')
}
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
  nextTick(() => {
    document.getElementById(target === 1 ? 'draft-url' : 'step-heading')?.focus({ preventScroll: true })
    document.getElementById('submission-steps')?.scrollIntoView({ block: 'start', behavior: 'instant' })
  })
}
const needsFreeCopy = computed(() => !isAppListing.value && isFreePlan.value)
const copyError = computed(() => {
  if (!needsFreeCopy.value) return ''
  if (form.name.trim().length < NAME_MIN) return pick('请填写至少 2 个字符的产品名称。','Enter at least 2 characters for the product name.')
  if (/https?:\/\//i.test([form.name, form.tagline, form.intro].join(' '))) {
    return pick('请把链接放在网址栏，介绍中只保留文字。','Keep links in the website field and use plain text here.')
  }
  if (form.tagline.trim().replace(/\s+/g, ' ').length < SHORT_MIN) return pick('请用至少 10 个字符说明产品功能。','Describe your product in at least 10 characters.')
  return ''
})
function nextStep(skipOptional = false) {
  error.value = ''
  if (step.value === 3 && shotUrl.value) addShot()
  if (step.value === 3 && downloadLinks.value.some(link => link.trim() && !legalLogoUrl(link.trim()))) {
    error.value = pick('请检查下载链接，使用以 https:// 或 http:// 开头的完整网址。','Check your download links. Use a complete https:// or http:// URL.')
  }
  if (step.value === 2) {
    const tagError = !isAppListing.value && submissionTagError(form.category,form.tags)
    if (!form.name.trim() || !form.tagline.trim() || (isAppListing.value && !form.intro.trim())) error.value = t('dir.submit.error_missing_fields')
    else if (copyError.value) error.value = copyError.value
    else if (!isAppListing.value && !form.category) {
      error.value = t('dir.submit.error_invalid_category')
      document.getElementById('tool-category')?.focus()
    }
    else if (tagError) error.value = mapError(tagError)
  }
  if (step.value === 3 && form.logo && !legalLogoUrl(form.logo)) error.value = t('dir.submit.error_bad_logo')
  if (error.value) return
  if (skipOptional && step.value === 2) {
    move(4)
    nextTick(() => lanePanel.value?.scrollIntoView({ block: 'start' }))
  } else move(step.value + 1)
}
const checklist = computed(() => [
  { label:pick('网站地址','Product link'), ready:!!form.website && !!draftUrl.value, required:true },
  { label:pick('产品名称','Product name'), ready:!!form.name.trim(), required:true },
  { label:pick('一句话介绍','Tagline'), ready:!!form.tagline.trim() && !copyError.value, required:true },
  ...(isAppListing.value ? [] : [{ label:pick('分类与标签','Category and tags'), ready:!!form.category && !submissionTagError(form.category,form.tags), required:true }]),
  { label:pick('Logo 图片','Product icon'), ready:!!legalLogoUrl(form.logo), required:false },
  { label:pick('详细介绍','Description'), ready:!!form.intro.trim(), required:isAppListing.value },
  { label:pick('产品截图','Screenshots'), ready:!!shots.value.length, required:false },
  { label:pick('同类产品','Related product'), ready:!!publisher.related, required:false },
  { label:pick('创始人信息','Founder details'), ready:!!form.maker.trim(), required:false },
])
const completion = computed(() => Math.round(100*checklist.value.filter(item => item.ready).length/checklist.value.length))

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
  // Imported from the URL preview or edited before submission.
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
type Receipt = { id: string; badgePending?: boolean; badgeVerified?: boolean; badgeHtml?: string; badgePage?: string; created_at?: number; duplicate?: boolean }
const done = ref<(Receipt & { paid:boolean }) | null>(null)
watch(done, value => {
  if (!value) return
  document.getElementById('submission-receipt')?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: 'instant' })
}, { flush:'post' })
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
  if (!extra) uncheckedLinkInput = false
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
  if (!extra) flow.add('check')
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
        form.logo = legalLogoUrl(info.icon)
        if (info.name) publisher.stage = 'Launched'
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
        form.tagline = (preview.short || '').replace(/https?:\/\/\S+/gi, '').trim()
        form.intro = (preview.long || '').replace(/https?:\/\/\S+/gi, '').trim()
        shots.value = preview.image ? [preview.image] : []
        form.logo = legalLogoUrl(preview.logo)
        if (!form.category && categoryOptions.value.some(c => c.value === preview.category)) form.category = preview.category!
        const allowed = new Set(liveTags.value.map(tag => tag.name_en))
        form.tags = (preview.tags || []).filter(tag => allowed.has(tag)).slice(0, 4)
        if (!form.tags.length) {
          const words = ' ' + form.tagline.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '
          const match = [...allowed].find(tag => tag.length >= 3 && words.includes(' ' + tag.toLowerCase() + ' '))
          if (match) form.tags = [match]
        }
      } else {
        form.name = target.hostname.replace(/^www\./, '')
        fetchNote.value = unreadPage.value
      }
    }
    drafted.value = true
    if (!extra) move(2)
    else stashDraft()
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
      step: step.value, shots: shots.value, publisher, downloadLinks: downloadLinks.value, relatedQuery: relatedQuery.value,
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
    step.value = [1,2,3,4].includes(Number(data.step)) ? Number(data.step) : 2
    shots.value = Array.isArray(data.shots) ? data.shots.slice(0,8).map(String) : []
    if (typeof data.publisher === 'object' && data.publisher) Object.assign(publisher,data.publisher)
    downloadLinks.value = Array.isArray(data.downloadLinks) && data.downloadLinks.length
      ? data.downloadLinks.slice(0,5).map(String) : [publisher.platformUrl || '']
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
  checklistOpen.value = window.matchMedia('(min-width: 1024px)').matches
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

const priceModels = computed(() => [
  { value:'Free', label:pick('完全免费','Free'), note:pick('所有功能免费使用','All features are free') },
  { value:'Freemium', label:pick('免费增值 / 试用','Freemium / trial'), note:pick('提供免费版或试用，也有付费计划','Free version or trial with paid plans') },
  { value:'Paid', label:pick('纯付费','Paid'), note:pick('需付费使用，无免费版本','Payment required, no free plan') },
])
const customPrice = ref(false)
const priceChoice = computed({
  get: () => customPrice.value || (form.pricingLabel && form.pricingLabel !== 'Free trial' && !priceModels.value.some(m => m.value === form.pricingLabel))
    ? 'custom' : form.pricingLabel,
  set: (value: string) => {
    customPrice.value = value === 'custom'
    form.pricingLabel = customPrice.value ? '' : value
  },
})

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
] as const)
const founderFields = computed(() => [
  { key:'role',label:pick('职位','Role') },{ key:'social',label:pick('开发者 X 账号','Maker X handle') },
  { key:'linkedIn',label:pick('开发者 LinkedIn','Maker LinkedIn') },
] as const)
const selectedLane = computed({
  get: () => plan.value !== 'free' ? 'paid' : badgeLane.value ? 'badge' : 'standard',
  set: (lane:string) => {
    plan.value = lane === 'paid' ? 'boost' : 'free'
    badgeLane.value = lane === 'badge'
    flow.add('selected_' + laneSegment())
    stashDraft()
  },
})
const flow = new Set<string>()
let uncheckedLinkInput = false
const lanePanel = ref<HTMLElement>()
const laneSegment = () => selectedLane.value === 'badge' ? 'badge' : plan.value
function flushFlow(outcome: string) {
  if (!flow.size) return
  flow.add(outcome)
  recordMetric('submit_flow', [...flow].join(','))
  flow.clear()
}
function leaveWizard() {
  if (flow.size && step.value === 1 && uncheckedLinkInput && draftUrl.value.trim() && !flow.has('check')) {
    flow.add('link_unchecked')
  }
  flushFlow('exit_' + submissionStages[step.value - 1])
}
function reachedStep() {
  if (!done.value) flow.add(submissionStages[step.value - 1]!)
}
onMounted(() => {
  reachedStep()
  window.addEventListener('pagehide', leaveWizard)
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', leaveWizard)
  leaveWizard()
})
watch(step, reachedStep)
watch(lanePanel, (panel, _, cleanup) => {
  if (!panel || !('IntersectionObserver' in window)) return
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    flow.add('shown_' + laneSegment())
    observer.disconnect()
  })
  observer.observe(panel)
  cleanup(() => observer.disconnect())
})
watch(existingPath, path => { if (path) flow.add('duplicate') })
watch(fetchNote, note => { if (note) flow.add('lookup') })
watch(error, message => {
  if (!message || step.value === 4) return
  flow.add(step.value === 1 ? 'url' : step.value === 3 ? 'media_url'
    : copyError.value || !form.name.trim() || !form.tagline.trim() || isAppListing.value ? 'copy'
    : !form.category ? 'category' : 'tags')
})
const boostPrice = computed(() => effectiveQuote('listing','boost').priceLabel)
const lanes = computed(() => [
  { id:'standard',name:pick('免费排队','Standard free review'),term:pick('人工审核','Manual review'),
    description:pick('每天 10 个普通名额，同一开发者或邮箱每天最多提交 3 款。仅接受可访问的真实产品，重复、垃圾或侵权内容不予收录。','Ten places a day, up to three products per developer or email. We review live products and decline duplicates, spam and infringing content.') },
  { id:'badge',name:pick('徽章加急','Badge priority'),term:pick('验证后自动审核','Automatic checks'),
    description:pick('不占普通名额。先提交，7 天内在官网首页安装并保留徽章。符合条件的网站验证后自动上线。','No daily quota. Submit now. Add the badge to your homepage within 7 days and keep it there. Eligible sites go live after verification.') },
  { id:'paid',name:pick('付费直接发布','Instant publishing'),term:boostPrice.value,
    description:pick('一次性支付 '+boostPrice.value+'，确认收款后直接发布。无需排队或安装徽章，不占普通名额。','Pay '+boostPrice.value+' once. Your product goes live on payment confirmation. No queue, badge or daily limit.') },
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
  if (copyError.value) {
    move(2)
    error.value = copyError.value
    return
  }
  if (!user.value) {
    flushFlow('login')
    stashDraft()
    await navigateTo(signInHref.value)
    return
  }
  if (!user.value.verifiedEmail) {
    flushFlow('login')
    stashDraft()
    const { url, ...query } = route.query
    const next = router.resolve({ path: route.path, query: { ...query, plan: plan.value } }).fullPath
    await navigateTo('/auth/google/start?next=' + encodeURIComponent(next), { external: true })
    return
  }
  if (form.logo.trim() && !legalLogoUrl(form.logo)) {
    move(3)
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
    flow.add('attempt')
    const res = await $fetch<Receipt & { ok: boolean; next?: string }>('/api/submit', {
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
        shots: shots.value,
        publisher: { ...publisher, ...Object.fromEntries(downloadLinks.value.map((url,i) => [i ? 'platformUrl'+(i+1) : 'platformUrl', url.trim()])) },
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

    flushFlow(res.duplicate ? 'duplicate' : selectedLane.value)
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
    done.value = { ...res, paid }
  } catch (err) {
    const data = (err as { data?: { message_zh?: string; message_en?: string; code?: string } })?.data
    const code = data?.code ?? ''
    flow.add(code.startsWith('duplicate') ? 'duplicate'
      : ['personal_daily_limit','global_daily_limit','email_unverified'].includes(code) ? code
      : ['too_short','no_links','required'].includes(code) ? 'copy' : code ? 'other' : 'server')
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
  uncheckedLinkInput = false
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
  form.category = categoryFromQuery(route.query.category)
  form.intro = ''
  form.tags = []
  form.features = ''
  customPrice.value = false
  form.pricingLabel = ''
  form.pricingUrl = ''
  badgeLane.value = true
  receiptVerified.value = false
  step.value = 1
  shots.value = []
  shotUrl.value = ''
  for (const key of Object.keys(publisher) as (keyof typeof publisher)[]) publisher[key] = ''
  publisher.sponsorship = 'no'
  downloadLinks.value = ['']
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
  <div id="submission-wizard">
  <div :class="{ 'wizard-grid': !done }">
  <div class="min-w-0">
  <template v-if="!done">
    <slot name="heading" />
    <details v-if="slots" class="queue-info">
      <summary>{{ pick('今日普通免费名额剩余','Standard free places left today') }} <strong>{{ slots.remaining }}/10</strong><ChevronDown :size="15" /></summary>
      <p class="field-hint">{{ pick('同一开发者或邮箱每天最多 3 款。北京时间零点重置。徽章和付费提交不限量。','Up to three per developer or email. Resets at midnight Beijing time. No limits for badge or paid submissions.') }}</p>
    </details>
    <p v-if="slots?.remaining === 0" class="mb-4 text-sm text-destructive" role="status">{{ pick('今天的 10 个普通免费名额已满。可放置徽章免费加急，或支付 '+boostPrice+' 直接发布。','All ten free places are taken today. Add the badge for priority review or publish now for '+boostPrice+'.') }}</p>
  </template>
  <ol v-if="!done" id="submission-steps" :aria-label="pick('投稿进度','Submission progress')" class="step-track">
    <li v-for="(label,index) in steps" :key="label" :aria-current="step === index+1 ? 'step' : undefined" :class="{ complete: index+1 < step }">
      <button type="button" :disabled="index+1 >= step || submitting || drafting" @click="move(index+1)">
        <span class="step-dot"><Check v-if="index+1 < step" :size="14" aria-hidden="true" /><template v-else>{{ index+1 }}</template></span>
        <span>{{ label }}</span>
      </button>
    </li>
  </ol>
  <div v-if="!drafted && bundleStart" class="mb-6 max-w-3xl">
    <DirectoryLaunchBundle v-model="bundleStart" />
  </div>
  <p v-if="existingPath" id="existing-listing" role="status" class="mb-4 rounded-lg border bg-card p-4">
    {{ pick('DirTool 已收录这款产品。', 'This product is already listed on DirTool.') }}
    <NuxtLink class="font-semibold text-primary underline" :to="publicPath(existingPath)">{{ pick('查看已有详情页', 'View existing listing') }} →</NuxtLink>
  </p>
  <section v-if="(!drafted || step === 1) && !done" class="entry-grid">
    <form class="panel entry-form" @submit.prevent="draftListing()">
      <h2 class="entry-label">{{ pick('1. 网站地址','1. Product URL') }}</h2>
      <p class="field-hint"><slot name="link-help" /></p>
      <label for="draft-url" class="font-semibold">{{ pick('网站地址','Product URL') }} <span class="text-destructive">*</span></label>
      <div class="check-link">
        <div class="url-field"><Link2 :size="20" aria-hidden="true" />
          <input id="draft-url" v-model="draftUrl" type="text" inputmode="url" autocomplete="url" autocapitalize="none" :spellcheck="false" required
            placeholder="https://" aria-describedby="url-hint" @input="uncheckedLinkInput = true" @paste="pasteLink($event)">
        </div>
        <button type="submit" :disabled="drafting" class="action-button">
          {{ drafting ? pick('正在读取网页…', 'Reading the page…') : pick('检查网站', 'Check product link') }} <ArrowRight :size="17" aria-hidden="true" />
        </button>
      </div>
      <p id="url-hint" class="field-hint">{{ pick('可先预览草稿再登录，结账前仍可更改方案。', 'Review your draft before signing in. You’ll confirm your plan before checkout.') }}</p>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    </form>
  </section>

  <div v-else-if="done" class="flex flex-col items-center gap-3 py-10 text-center">
    <Icon name="circle-check" :size="40" class="text-emerald-500" />
    <h2 id="submission-receipt" tabindex="-1" class="scroll-mt-24 text-xl font-semibold outline-none">
      {{ done.badgePending && !receiptVerified ? pick('投稿已收到，请安装官网徽章','Submission received. Install your badge') : t('directory.submit_success_title') }}
    </h2>
    <p v-if="done.duplicate" class="text-sm">{{ pick('已找到你之前的投稿，以下是原申请的进度。','We found your existing submission. Here is its current status.') }}</p>
    <DirectoryListingBadgeInstall v-if="done.badgePending" @verified="receiptVerified = true" :submission-id="done.id" :initial-html="done.badgeHtml"
      :initial-page="done.badgePage || (isAppListing ? '' : form.website)" :deadline="(done.created_at || Math.floor(Date.now()/1000)) + 604800" />
    <p v-else-if="done.badgeVerified">{{ pick('徽章已验证，产品已进入优先审核。','Badge verified. Your product is in priority review.') }}</p>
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

        <div class="panel field-panel min-w-0 space-y-5">
          <div>
            <h2 id="step-heading" tabindex="-1" class="text-xl font-semibold">{{ step }}. {{ step === 4 ? pick('创始人与竞品平替','Founder & competitors') : steps[step-1] }}</h2>
            <p class="field-hint mt-2">{{ step === 2 ? pick('确认并完善从产品页面提取的信息。','Check and complete the information imported from your product page.')
              : step === 3 ? pick('添加 Logo、产品截图，选择定价模式并提供优惠码。','Add your logo and screenshots, choose a pricing model and include an offer.')
              : pick('添加创始人信息，关联 DirTool 已收录的同类产品。','Add founder details and connect related products listed on DirTool.') }}</p>
          </div>
          <template v-if="step === 2">
          <div class="space-y-2">
            <label for="tool-name" class="text-sm leading-none font-medium">
              {{ pick('产品名称','Product name') }} <span class="text-destructive">*</span>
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
              {{ pick('一句话介绍','Tagline') }} <span class="text-destructive">*</span>
            </label>
            <input
              id="tool-tagline"
              v-model="form.tagline"
              type="text"
              maxlength="200"
              :minlength="needsFreeCopy ? SHORT_MIN : 1"
              :placeholder="t('dir.submit.field_tagline_ph')"
              class="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
            <p v-if="needsFreeCopy" class="field-hint">{{ pick('至少 10 个字符','At least 10 characters') }}</p>
          </div>

          <div class="field-pair">
          <div v-if="!isAppListing" class="space-y-2">
            <label for="tool-category" class="text-sm leading-none font-medium">
              {{ t('dir.submit.field_category') }}
              <span class="text-destructive" aria-hidden="true">*</span>
            </label>
            <select id="tool-category" v-model="form.category" required :aria-describedby="form.category ? undefined : 'category-hint'">
              <option value="" disabled>{{ t('dir.submit.field_category_ph') }}</option>
              <option v-for="option in categoryOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
            <p v-if="!form.category" id="category-hint" class="field-hint">
              {{ pick('请选一个最符合产品用途的分类。', 'Choose the category that best describes your product.') }}
            </p>
          </div>

          <label class="grid gap-1">{{ pick('产品阶段（选填）','Product stage (optional)') }}
            <select v-model="publisher.stage">
              <option value="">{{ pick('暂不披露','Not disclosed') }}</option><option value="Beta">{{ pick('测试中','Beta') }}</option>
              <option value="Launched">{{ pick('已上线','Launched') }}</option><option value="Growing">{{ pick('成长期','Growing') }}</option>
            </select>
          </label>
          </div>
          <template v-if="!isAppListing">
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
              {{ isAppListing ? pick('应用简介（必填）','App description (required)') : pick('详细介绍（选填）','Description (optional)') }}
            </label>
            <p class="field-hint">{{ pick('介绍产品能解决什么问题、面向谁，以及如何使用。','What does it do, who is it for and how does it work?') }}</p>
            <textarea
              id="tool-intro"
              v-model="form.intro"
              rows="9"
              :placeholder="t('dir.submit.field_intro_ph')"
              class="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          </template>
          <template v-if="step === 3">
          <div class="field-pair">
            <div class="min-w-0 space-y-2">
              <label class="grid gap-2 text-sm">{{ pick('Logo 图片地址','Logo URL') }}
                <input v-model.trim="form.logo" inputmode="url" placeholder="https://">
              </label>
              <DirectoryImageField v-if="user" :label="pick('上传 Logo','Upload logo')" :value="form.logo" :max-size-m-b="2" @change="form.logo = $event" />
              <img v-else-if="form.logo" :src="form.logo" alt="" class="size-14 rounded-lg object-contain">
              <NuxtLink v-else :to="signInHref" @click="stashDraft" class="text-sm underline">{{ pick('登录后上传图标','Sign in to upload an icon') }}</NuxtLink>
              <p class="field-hint">{{ t('dir.submit.field_logo_hint') }}</p>
            </div>
            <div class="min-w-0 space-y-2">
              <label class="grid gap-2 text-sm">{{ pick('产品截图地址','Product screenshot URL') }}
                <input v-model.trim="shotUrl" inputmode="url" placeholder="https://" @keydown.enter.prevent="addShot" @change="addShot">
              </label>
              <DirectoryImageField v-if="user && shots.length < 8" :key="shots.length" :label="pick('上传产品图片','Upload product image')" value="" @change="url => { if (url) shots.push(url) }" />
              <div v-if="shots.length" class="flex flex-wrap gap-2">
                <button v-for="(src,index) in shots" :key="src" type="button" class="relative" :aria-label="pick('移除图片 ','Remove image ')+(index+1)" @click="shots.splice(index,1)">
                  <img :src="src" alt="" class="h-16 max-w-28 rounded object-contain">
                  <span class="absolute top-0 right-0 rounded-full bg-black px-1.5 text-xs text-white">×</span>
                </button>
              </div>
              <p class="field-hint">{{ pick('自动导入可用的官网预览图或商店截图。粘贴网址即可添加，最多 8 张。','Available social previews or store images are imported. Paste a URL to add more, up to eight.') }}</p>
            </div>
          </div>
          <fieldset class="space-y-2">
            <legend class="font-semibold">{{ pick('定价模式','Pricing model') }}</legend>
            <div class="price-options">
              <label v-for="model in priceModels" :key="model.value" class="lane-card"  :class="{ chosen:priceChoice === model.value || (model.value === 'Freemium' && priceChoice === 'Free trial') }">
                <input v-model="priceChoice" type="radio" name="pricing" :value="model.value === 'Freemium' && priceChoice === 'Free trial' ? 'Free trial' : model.value">
                <span><strong>{{ model.label }}</strong><small class="mt-1 block">{{ model.note }}</small></span>
              </label>
            </div>
            <select v-if="priceChoice === 'Freemium' || priceChoice === 'Free trial'" v-model="priceChoice" :aria-label="pick('免费方式','Free access')">
              <option value="Freemium">{{ pick('提供长期免费版','Free plan available') }}</option>
              <option value="Free trial">{{ pick('仅限时免费试用','Limited free trial') }}</option>
            </select>
            <div class="flex flex-wrap gap-4 text-sm">
              <label><input v-model="priceChoice" type="radio" name="pricing" value=""> {{ pick('以官网为准','See website') }}</label>
              <label><input v-model="priceChoice" type="radio" name="pricing" value="custom"> {{ pick('自定义价格','Custom pricing') }}</label>
            </div>
            <p class="field-hint">{{ pick('选填，帮助用户了解使用成本。','Optional. Help readers understand the cost of using your product.') }}</p>
          </fieldset>
          <div v-if="priceChoice === 'custom'" class="space-y-2">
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

          <div class="field-pair">
            <label v-for="field in mediaFields" :key="field.key" class="grid gap-2 text-sm">{{ field.label }}
              <input v-model="publisher[field.key]" :placeholder="field.key === 'deal' ? pick('例如，前 3 个月 8 折','20% off for 3 months') : 'SAVE20'" maxlength="300">
            </label>
          </div>
          <fieldset class="space-y-2">
            <legend class="text-sm font-semibold">{{ pick('多平台下载 / 商店链接','Download and store links') }}</legend>
            <div v-for="(_,i) in downloadLinks" :key="i" class="flex items-center gap-2">
              <input v-model="downloadLinks[i]" type="url" maxlength="300" placeholder="https://" :aria-label="pick('下载链接 ','Download link ')+(i+1)">
              <button v-if="downloadLinks.length > 1" class="shrink-0 text-sm underline" type="button" @click="downloadLinks.splice(i,1)">{{ pick('移除','Remove') }}</button>
            </div>
            <p class="field-hint">{{ pick('可添加 App Store、Google Play、Chrome 扩展商店、Steam 等链接。','Add App Store, Google Play, Chrome Web Store or Steam links.') }}</p>
            <button v-if="downloadLinks.length < 5" type="button" class="text-sm font-semibold text-primary" @click="addDownload">+ {{ pick('添加链接','Add link') }}</button>
          </fieldset>
          </template>
          <template v-if="step === 4">
          <label class="flex gap-2"><input v-model="publisher.openSource" type="checkbox" true-value="yes" false-value="">{{ pick('这是一个开源项目吗？','Is this an open-source project?') }}</label>
          <label class="grid gap-2 text-sm">{{ pick('产品的官方 X（Twitter）账号','Official product X (Twitter) account') }}
            <input v-model="publisher.companySocial" placeholder="@ productname" maxlength="100">
            <small class="field-hint">{{ pick('只需输入账号名，无需加 @ 符号。','Enter the handle without @.') }}</small>
          </label>
          <label class="grid gap-1 text-sm">{{ pick('竞争对手 / 同类产品','Competitors / related products') }}
            <input v-model="relatedQuery" @input="publisher.related = ''" class="rounded border p-2" :placeholder="pick('搜索产品名称','Search by product name')">
          </label>
          <p class="field-hint">{{ pick('仅可关联 DirTool 已收录的产品。输入至少两个字符后，从搜索结果中选择。','Type at least two characters and select a product listed on DirTool.') }}</p>
          <button v-for="match in matches" :key="match.slug" type="button" class="mr-2 rounded border px-3 py-1" @click="publisher.related = match.slug; relatedQuery = match.name; matches = []">{{ match.name }}</button>
          <div class="field-pair">
            <label class="grid gap-2 text-sm">{{ pick('创始人姓名','Founder name') }}<input v-model="form.maker" maxlength="60"></label>
            <label v-for="field in founderFields" :key="field.key" class="grid gap-2 text-sm">{{ field.label }}
              <input v-model="publisher[field.key]" :placeholder="field.key === 'social' ? '@ username' : field.key === 'linkedIn' ? 'https://' : ''" maxlength="300">
            </label>
          </div>
          <fieldset class="space-y-2 rounded-xl border p-4">
            <legend class="px-1 font-semibold">{{ pick('赞助链接','Sponsored links') }}</legend>
            <p class="field-hint">{{ pick('选填，不影响审核和排名。你是否愿意在自己的网站放置付费赞助链接？链接需标注 rel="sponsored"。','Optional. Would you accept paid links on your website? Mark them rel="sponsored". Your answer does not affect review or ranking.') }}</p>
            <div class="flex flex-wrap gap-2">
              <label v-for="choice in ['yes','no']" :key="choice" class="lane-card" :class="{ chosen: publisher.sponsorship === choice }">
                <input type="radio" name="sponsorship" v-model="publisher.sponsorship" :value="choice">{{ choice === 'yes' ? pick('接受，收费','Yes, paid') : pick('不接受','No') }}
              </label>
            </div>
          </fieldset>
          <div class="space-y-2">
            <p class="text-sm font-medium">{{ pick('投稿联系邮箱', 'Submission email') }}</p>
            <p class="break-all text-sm">{{ user?.verifiedEmail ? user.email : pick('登录后使用已验证的 Google 邮箱接收回执。', 'Sign in to use your verified Google email for receipts.') }}</p>
          </div>
          </template>
        </div>

      <section v-if="step === 4" ref="lanePanel" class="panel lane-panel mt-6">
        <h2 class="mb-3 text-lg font-semibold">{{ pick('审核速度','Review speed') }}</h2>
        <p class="field-hint mb-4">{{ pick('每天 10 个普通免费名额。放徽章可优先审核，支付 '+boostPrice+' 后直接发布。','Ten free places per day. Use a badge for priority review or publish instantly for '+boostPrice+'.') }}</p>
        <fieldset class="lane-grid"><legend class="sr-only">{{ pick('审核方式','Review options') }}</legend>
          <label v-for="lane in lanes" :key="lane.id" class="lane-card" :class="{ chosen: selectedLane === lane.id }">
            <input type="radio" name="review-lane" :value="lane.id" v-model="selectedLane" class="mt-1">
            <span class="min-w-0 flex-1"><span class="lane-title"><strong>{{ lane.name }}</strong>
              <template v-if="lane.id === 'badge'"><b>{{ pick('推荐','Recommended') }}</b><b class="free">{{ pick('免费','Free') }}</b></template>
              <span>{{ lane.term }}</span></span><small class="mt-1 block leading-relaxed">{{ lane.description }}</small></span>
          </label>
        </fieldset>
        <div v-if="selectedLane === 'badge'" class="mt-4 flex flex-wrap items-center gap-3">
          <img src="/badge.svg" width="180" height="48" alt="Listed on DirTool">
          <span class="field-hint">{{ pick('提交后会显示专属 HTML 安装代码。','Your personal HTML code appears after you submit.') }}</span>
        </div>
        <details v-if="selectedLane === 'badge'" class="mt-3 text-sm text-muted-foreground">
          <summary class="cursor-pointer">{{ pick('徽章安装与复查规则','Badge installation and verification rules') }}</summary>
          <p class="mt-2 leading-relaxed">{{ pick('请在 7 天内把「Listed on DirTool」徽章放在产品官网首页并保留。验证通过且符合条件的网站自动上线，其余转人工优先审核，不占普通名额。7 天内未验证，申请将关闭，产品不会发布。上线后若徽章连续缺失 72 小时，官网链接将改为 nofollow。','Add the Listed on DirTool badge to your homepage within seven days and keep it there. Eligible websites go live automatically after verification. Others receive priority manual review. No daily limit applies. Unverified requests close after seven days. After publication, 72 hours of confirmed absence changes your website link to nofollow.') }}</p>
        </details>
        <DirectoryLaunchBundle v-if="plan === 'boost'" v-model="bundleStart" />
        <p v-if="promoOn" class="mt-3 text-xs text-muted-foreground">
          {{ pick(`黑五优惠截止 ${deadline} Asia/Shanghai。`, `Black Friday pricing ends ${deadline} Asia/Shanghai.`) }}
        </p>
      </section>

      <p v-if="step === 4" class="mt-4 text-sm text-muted-foreground" role="status">
        {{ isFreePlan
          ? badgeLane ? pick('提交后可在「我的提交」中再次查看代码和验证状态。','Return to My submissions for your code and verification status.')
          : slots?.remaining === 0 ? pick('今天的普通名额已满，北京时间零点重新开放。','Standard places are full for today. They reopen at midnight Beijing time.')
          : pick('免费提交，人工审核通过后上线。', 'No charge. Your listing goes live after approval.')
          : pick(`一次性支付 ${paidPrice}，付款成功立即上线。不会自动续费。`, `Pay ${paidPrice} once. Go live as soon as payment is confirmed. No renewal.`) }}
      </p>
      <p v-if="error" role="alert" class="mt-4 text-sm text-destructive">
        {{ error }}
        <NuxtLink v-if="savedUnpaid" class="ml-2 underline" :to="localePath('/settings/submissions')">
          {{ t('directory.submit_view_submissions') }}
        </NuxtLink>
      </p>

      <button v-if="step === 2 && checklist.every(item => !item.required || item.ready)"
        type="button" class="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        @click="nextStep(true)">
        {{ pick('跳过选填项，直接选择审核方式','Skip optional fields and choose review') }} <ArrowRight :size="16" />
      </button>
      <div class="form-actions">
      <button type="button" class="back-button" :disabled="submitting || drafting" @click="move(step-1)"><ChevronLeft :size="16" aria-hidden="true" />{{ pick('上一步','Back') }}</button>
      <button v-if="step < 4" type="submit" class="action-button">{{ pick('下一步','Continue') }} <ArrowRight :size="17" aria-hidden="true" /></button>
      <button v-else
        type="submit"
        :disabled="submitting || drafting"
        class="action-button"
      >
        {{
          submitting
            ? t('common.pricing.processing')
            : !user
              ? isFreePlan
                ? pick('用 Google 登录以保存这份草稿', 'Sign in with Google to save this draft')
                : pick(`用 Google 登录后付款 · ${paidPrice}`, `Sign in with Google to pay ${paidPrice}`)
              : isFreePlan
                ? pick('提交审核','Submit for review')
                : t('dir.submit.btn_pay', { price: paidPrice })
        }}
      </button>
      </div>
    </form>

  </template>

  </div>
  <aside v-if="!done" class="panel checklist">
    <details :open="checklistOpen" @toggle="checklistOpen = ($event.currentTarget as HTMLDetailsElement).open">
      <summary>{{ pick('发布清单','Submission checklist') }}<strong>{{ completion }}%</strong><ChevronDown :size="16" /></summary>
      <p class="field-hint mt-2">{{ pick('提交前请核对产品发布详情。','Review your listing before submitting.') }}</p>
      <progress class="my-3 w-full accent-orange-700" :value="completion" max="100" :aria-label="pick('完善度','Profile completeness')" />
      <div v-for="required in [true,false]" :key="String(required)">
        <h3 class="mt-3 text-xs font-semibold text-muted-foreground">{{ required ? pick('必填项','Required') : pick('强烈推荐项','Strongly recommended') }}</h3>
        <ul><li v-for="item in checklist.filter(i => i.required === required)" :key="item.label">
          <span>{{ item.label }}</span>
          <small :class="{ ready: item.ready }"><Check v-if="item.ready" :size="14" />{{ item.ready ? pick('已完善','Complete') : pick('待填写','Missing') }}</small>
        </li></ul>
      </div>
    </details>
  </aside>
  </div>
  <section v-if="!done" class="mt-12 max-w-5xl pb-4">
    <h2 class="mb-4 text-xl font-semibold">{{ t('dir.submit.faq_title') }}</h2>
    <details v-for="item in faq" :key="item.q" class="border-t border-border">
      <summary class="cursor-pointer py-4 text-sm font-semibold">{{ item.q }}</summary>
      <p class="max-w-3xl pb-4 text-sm leading-relaxed text-muted-foreground">{{ item.a }}</p>
    </details>
  </section>
  </div>
</template>

<style scoped>
#submission-wizard {
/* The wizard shares the directory palette; layout changes stay local to the form. */
.step-track {
  display: flex; padding: 0; margin: 0 0 1.5rem; list-style: none;
  border-bottom: 1px solid var(--border); scroll-margin-top: 4rem;
}
.step-track li { flex: 1; min-width: 0; border-bottom: 2px solid transparent; }
.step-track li[aria-current] { border-color: var(--primary); }
.step-track button {
  display: flex; align-items: center; gap: .65rem; width: 100%; min-height: 48px;
  padding: .5rem .25rem .75rem; text-align: start; font-size: .875rem; font-weight: 600;
  color: var(--muted-foreground); cursor: pointer;
}
.step-track button:disabled { cursor: default; opacity: 1; }
.step-track [aria-current] button, .step-track .complete button { color: var(--foreground); }
.step-dot {
  display: inline-grid; place-items: center; flex: none; border-radius: 50%;
  width: 26px; height: 26px; border: 1px solid var(--input); font-size: .75rem;
}
[aria-current] .step-dot { color: white; background: #9e3b0c; border-color: transparent; }
.complete .step-dot { color: var(--accent-foreground); background: var(--accent); border-color: transparent; }
.panel {
  min-width: 0; border: 1px solid var(--border); border-radius: 18px; background: var(--card);
  padding: clamp(1rem, 2.5vw, 1.75rem); box-shadow: 0 2px 6px rgb(40 30 20 / 4%);
}
.entry-grid { display: grid; gap: 1rem; }
.entry-form { display: grid; align-content: center; gap: .9rem; }
.entry-label, .checklist summary { font-size: 1rem; font-weight: 700; }
.entry-label { font-size: 1.25rem; letter-spacing: -.02em; }
.url-field {
  display: flex; gap: .75rem; align-items: center; padding-inline: .9rem; min-height: 50px;
  border: 1px solid var(--input); border-radius: 10px; background: var(--background); color: var(--muted-foreground);
}
.url-field:focus-within, .field-panel :is(input,textarea,select):focus-visible {
  outline: 2px solid var(--primary); outline-offset: 2px;
}
.url-field input { min-width: 0; flex: 1; height: 48px; border: 0; outline: 0; background: transparent; color: var(--foreground); font-size: 1rem; }
.field-hint, .lane-card small { color: var(--muted-foreground); font-size: .825rem; line-height: 1.6; }
.action-button, .back-button {
  display: inline-flex; justify-content: center; align-items: center; gap: .6rem;
  min-height: 44px; padding: .65rem 1.2rem; border-radius: 10px; font-weight: 650; cursor: pointer;
}
.action-button { justify-self: start; background: var(--action); color: var(--action-foreground); }
.action-button:hover { background: var(--action-hover); }
.action-button:disabled, .back-button:disabled { cursor: wait; opacity: .65; }
.back-button { border: 1px solid var(--input); background: var(--card); }
.wizard-grid { display: grid; gap: 1.5rem; grid-template-columns: minmax(0,1fr); }
.queue-info { margin-bottom: 1.8rem; }
.queue-info summary { display: inline-flex; align-items: center; gap: .6rem; padding: .45rem .85rem; background: var(--card); border: 1px solid var(--border); border-radius: 9px; cursor: pointer; font-size: .875rem; }
.queue-info p { margin-block-start: .5rem; }
.check-link, .field-pair, .price-options { display: grid; gap: 1rem; grid-template-columns: minmax(0,1fr); }
.field-pair > * { min-width: 0; align-content: start; }
.price-options { gap: .5rem; }
.field-panel .lane-card { align-items: center; font-size: .85rem; padding: .65rem; gap: .5rem; }
.lane-title { display: flex; flex-wrap: wrap; gap: .45rem; align-items: center; }
.lane-title > span { margin-inline-start: auto; color: var(--muted-foreground); font-size: .85rem; }
.lane-title b { border-radius: 1rem; padding: .15rem .5rem; background: var(--action); color: var(--action-foreground); font-size: .72rem; }
.lane-title b.free { background: #d1fae5; color: #065f46; }
.checklist .ready { display: inline-flex; gap: .2rem; align-items: center; color: #08794f; }
.checklist progress { height: .45rem; border-radius: 1rem; overflow: hidden; }
.field-panel :is(input:not([type=checkbox]):not([type=file]):not([type=radio]), textarea, select) {
  width: 100%; min-width: 0; border: 1px solid var(--input); border-radius: 9px;
  padding: .65rem .8rem; background-color: var(--card); color: var(--foreground); font-size: 1rem;
}
.field-panel :is(input:not([type=checkbox]):not([type=file]):not([type=radio]), select) { height: 44px; }
.field-panel select { cursor: pointer; }
.field-panel label:has(input[type=checkbox]:checked) { color: var(--accent-foreground); background-color: var(--accent); }
.field-panel fieldset label { min-height: 34px; cursor: pointer; }
& :is(input[type=radio],input[type=checkbox]) { accent-color: #a54010; }
.checklist { align-self: start; }
.checklist summary { display: flex; align-items: center; gap: .5rem; list-style: none; cursor: pointer; }
.checklist summary::-webkit-details-marker { display: none; }
.checklist strong { margin-inline-start: auto; color: var(--accent-foreground); }
.checklist details[open] summary svg { transform: rotate(180deg); }
.checklist li { display: flex; align-items: center; gap: .5rem; padding-block: .45rem; font-size: .875rem; }
.checklist small { margin-inline-start: auto; font-size: .75rem; color: var(--muted-foreground); }
.lane-grid { display: grid; gap: .75rem; }
.lane-card { display: flex; align-items: start; gap: .7rem; padding: 1rem; border: 1px solid var(--input); border-radius: 12px; cursor: pointer; }
.lane-card.chosen { background: var(--accent); border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary); }
.lane-panel { scroll-margin-top: 5rem; }
.form-actions { display: flex; justify-content: space-between; align-items: center; gap: .75rem; margin-top: 1.5rem; }
@media (min-width: 768px) {
  .check-link { grid-template-columns: minmax(0,1fr) auto; gap: .7rem; }
  .field-pair { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .field-pair > :last-child:nth-child(odd) { grid-column: 1/-1; }
  .price-options { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .step-track button { font-size: .8rem; gap: .4rem; }
  .step-track li:not(:last-child) button::after { content: ""; height: 1px; background: var(--border); flex: 1; }
}
@media (min-width: 1024px) {
  .wizard-grid { grid-template-columns: minmax(0, 1fr) minmax(276px,31%); gap: 2.25rem; }
  .checklist { position: sticky; top: 5rem; }
}
@media (max-width: 639px) {
  .step-track { margin-bottom: 1rem; }
  .checklist { grid-row: 1; padding-block: .8rem; }
  .lane-card { padding: .8rem; }
  .lane-title { gap: .35rem; }
  .lane-title > span { font-size: .77rem; }
  .price-options .lane-card { padding: .75rem; }
  .step-track button { flex-direction: column; align-items: start; gap: .35rem; font-size: .75rem; }
  .step-dot { width: 22px; height: 22px; }
  .entry-form .action-button, .form-actions .action-button { flex: 1; justify-self: stretch; }
}

}
</style>
