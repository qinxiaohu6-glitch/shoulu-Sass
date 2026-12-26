<script setup lang="ts">
import { NuxtLink } from '#components'
import { centsLabel } from '~~/shared/content/campaign'
import { adPriceCents, bundleActive, LAUNCH_BUNDLE } from '~~/shared/content/pricing'
import { englishCount } from '~~/shared/utils/english-count'
import { liveRankingRows } from '~~/shared/utils/archive-rows'
import { listingBoardWeekId, sortWeeklyPlacement } from '~~/shared/utils/board-listing'
import { weekFromQuery, weekPresentation } from '~~/shared/utils/weekly-board'
import { adAfterRank } from '~~/shared/utils/feed-ad'
import { effectiveQuote } from '~~/shared/utils/pricing-effective'
import { slugForPlacementUrl, samePlacementUrl } from '~~/shared/utils/billboard'
import {
  SCHEMA_SITE,
  SCHEMA_SITE_NAME,
  faqPageSchema,
  itemListSchema,
  schemaJson,
  siteEntitySchema,
} from '~~/shared/utils/schema'
import { CONTACT_EMAIL, SOCIAL_X_URL } from '~~/shared/content/site-contact'

const { lang, isZh, pick } = useLang()
const localePath = usePublicPath()
const route = useRoute()

const submitted = await useSubmittedTools()
const submittedApps = await useSubmittedApps({ key: 'home-submitted-apps' })
const overrides = useOverrides()
const { categories: liveCategories } = useDirectoryMeta()
const { homeGrid, ranked: billboardRanked } = await useBillboard()
const boardData = await useBoardData()

/**
 * Slots 1–2 ride the left rail and 3–5 the right, so reading the page
 * left-to-right still runs 1→5. Splitting 3/2 would put rank 3 in the left
 * column and rank 1 in the right.
 */

const liveBillboards = computed(() => homeGrid.value.filter(cell => cell.kind === 'live'))
const billboardLeft = computed(() => liveBillboards.value.slice(0, 2))
const billboardRight = computed(() => liveBillboards.value.slice(2))

const all = computed(() =>
  mergeDirectory(orderedTools(lang.value, overrides.value), submitted.value, overrides.value),
)

const sampleListing = computed(() => all.value.find(t => t.slug === 'unionuser') ?? all.value[0])

const failedPreview = ref('')
const previewShot = computed(() => {
  const shot = sampleListing.value?.shots?.[0]
  if (!shot || shot === sampleListing.value?.logo) return ''
  return /^(https?:\/\/|\/)/i.test(shot) ? shot : '/assets/img/screenshots/' + shot
})

/** The app slot is deliberately separate from the ranked product feed and ad rows. */
const homeApps = computed(() => submittedApps.value.slice(0, 3))
const billboardKeys = computed(
  () => new Set(billboardRanked.value.map((row) => samePlacementUrl(row.url))),
)

/** Paid Billboard URLs that also have a real listing → our own product page. */
const billboardProductSlugs = computed(() => {
  const out: Record<string, string> = {}
  for (const row of billboardRanked.value) {
    const slug = slugForPlacementUrl(row.url, all.value, overrides.value.hidden)
    if (slug) out[row.url] = slug
  }
  return out
})

function launchBadges(tool: { url?: string; plan?: string; is_featured?: boolean; is_paid?: boolean }): string[] {
  const badges: string[] = []
  if (tool.url && billboardKeys.value.has(samePlacementUrl(tool.url))) badges.push('BILLBOARD')
  if (tool.plan === 'boost' && tool.is_paid) badges.push('BOOST')
  else if (tool.plan === 'pro' && tool.is_paid) badges.push('PRO')
  else if (tool.is_paid && (tool.plan === 'featured' || tool.is_featured)) badges.push('FEATURED')
  return badges
}

const featuredPool = computed(() =>
  all.value.filter(
    (tool) => tool.is_paid && (tool.plan === 'featured' || tool.plan === 'pro' || tool.is_featured),
  ),
)

/** Last finished week's podium, from the board archive. Empty when there is none. */
const lastWeekTop3 = computed(() => {
  const week = boardData.value.history?.[0]
  if (!week) return []
  // A row whose listing has since been deleted has no name to show and no page
  // to link to, so it drops out and the podium takes the next live listing.
  return sortWeeklyPlacement(
    liveRankingRows(week.ranking, all.value).filter((row) => Number(row.votes) > 0),
    (row) => ({
      slug: row.slug,
      paid: Boolean(row.tool.is_paid),
      votes: Number(row.votes) || 0,
      priorRank: row.rank,
    }),
  )
    .slice(0, 3)
    .map((row, i) => ({
      slug: row.slug,
      name: row.tool.name,
      logo: row.tool.logo,
      short: row.tool.short,
      votes: Number(row.votes) || 0,
      rank: i + 1,
    }))
})

type FeedRow = {
  slug: string
  name: string
  short: string
  logo: string
  category: string
  url?: string
  plan?: string
  is_featured?: boolean
  is_paid?: boolean
  maker?: string
  votes: number
  rank: number
  badges: string[]
}

type WeekGroup = {
  id: string
  label: string
  current: boolean
  rows: FeedRow[]
}

function decorate(
  tool: { slug: string; name: string; short: string; logo: string; category: string; url?: string; plan?: string; is_featured?: boolean; is_paid?: boolean; maker?: string } | undefined,
  slug: string,
  votes: number,
  rank: number,
): FeedRow {
  return {
    slug,
    name: tool?.name ?? slug,
    short: tool?.short ?? '',
    logo: tool?.logo ?? '',
    category: tool?.category ?? '',
    url: tool?.url,
    plan: tool?.plan,
    is_featured: tool?.is_featured,
    is_paid: tool?.is_paid,
    maker: tool?.maker,
    votes,
    rank,
    badges: tool ? launchBadges(tool) : [],
  }
}

/**
 * One continuous board, grouped by ISO week.
 *
 * Each week's list is the products that *went live* that week. A submission
 * carries `live_at` (payment time, or the owner's approval time). Catalogue
 * rows and older hand-added rows have no approval stamp and stay on
 * `created_at`, so they do not vanish. Vote counts are merged in from
 * `/api/board`; a product with no vote still appears. Paid listings stay
 * ahead of listings the owner approved by hand. Inside that block, a
 * highlight then votes decide. All week ids come from real timestamps.
 */
/** Every public listing bucketed by the UTC ISO week it went live. */
const allByWeek = computed(() => {
  const map = new Map<string, typeof all.value>()
  for (const tool of all.value) {
    const wk = listingBoardWeekId(tool)
    if (!wk) continue
    const bucket = map.get(wk) ?? []
    bucket.push(tool)
    map.set(wk, bucket)
  }
  return map
})

/** Weeks that actually have listings, newest first — the switcher's ruler. */
const availableWeeks = computed(() => [...allByWeek.value.keys()].sort().reverse())

/** The selected week the board API resolved (?year=&week=, else current). */
const requestedWeekId = computed(() =>
  boardData.value.week?.id || boardData.value.current?.id || '',
)

/**
 * The week the feed renders.
 *
 * On Monday morning the open week has no launches yet, so `requestedWeekId`
 * points at an empty bucket and the page would open with "no votes yet" under
 * a live week label — every Monday, on the busiest page. Falling back to the
 * newest week that does have rows keeps something to read; the header prints
 * that week's real date range, and the switcher still reaches the open week.
 * An explicit ?year=&week= is honoured either way: if a visitor asked for an
 * empty week, that is the answer.
 */
const activeWeekId = computed(() => {
  const requested = requestedWeekId.value
  if (!requested) return availableWeeks.value[0] || ''
  if (weekFromQuery(route.query as Record<string, unknown>)) return requested
  if ((allByWeek.value.get(requested)?.length ?? 0) > 0) return requested
  return availableWeeks.value[0] || requested
})

/**
 * The board shows ONE week at a time — the selected week's listings. Paid
 * listings stay ahead of listings the owner approved by hand; inside each
 * group a highlight, then votes. Time travel is the WeekSwitcher's job; no
 * infinite stacking. Vote counts come from that week's `/api/board` response;
 * a listing with no vote still appears and sorts last in its group.
 */
const weekGroups = computed<WeekGroup[]>(() => {
  const payload = boardData.value
  const id = activeWeekId.value
  const tools = allByWeek.value.get(id) ?? []

  // Vote counts for the week on screen. `activeWeekId` can fall back to the
  // newest week that has rows (see above), and `/api/board` answers the
  // *requested* week — so the ranking has to be looked up by id across the
  // current week, the selected one and the archive. Reading `payload.week`
  // blindly printed 0 votes on every row whenever the fallback kicked in.
  const votesBySlug = new Map<string, number>()
  const boardWeek = [payload.current, payload.week, ...(payload.history ?? [])].find(
    (week) => week?.id === id,
  )
  const rankBySlug = new Map<string, number>()
  for (const row of boardWeek?.ranking ?? []) {
    votesBySlug.set(row.slug, Number(row.votes) || 0)
    if (row.rank != null) rankBySlug.set(row.slug, row.rank)
  }

  const decorated = tools.map((tool, index) =>
    decorate(tool, tool.slug, votesBySlug.get(tool.slug) ?? 0, index + 1),
  )
  const rows = sortWeeklyPlacement(decorated, (row, index) => ({
    slug: row.slug,
    paid: Boolean(row.is_paid),
    highlighted: row.badges.length > 0,
    votes: row.votes,
    priorRank: rankBySlug.get(row.slug),
    order: index,
  })).map((row, index) => ({ ...row, rank: index + 1 }))

  if (!tools.length) return []
  const presentation = weekPresentation(id)
  return [{
    id,
    label: presentation ? (isZh.value ? presentation.label_zh : presentation.label_en) : id,
    current: id === payload.current?.id,
    rows,
  }]
})

const weekVotes = computed(() => weekGroups.value[0]?.rows.reduce((sum, row) => sum + row.votes, 0) ?? 0)
const realFeed = computed(() => weekGroups.value.reduce((sum, group) => sum + group.rows.length, 0))

/**
 * Dev-only visual preview. The local D1 has no votes, so the board renders
 * empty in development and the new row styling cannot be reviewed. This fake
 * feed is guarded by `import.meta.dev` — it is stripped from the production
 * build — and is clearly labelled in the UI as sample data. It never ships.
 */
const PREVIEW_GROUPS: WeekGroup[] = [
  {
    id: 'preview-current',
    label: isZh.value ? '本周 · 实时' : 'This week · live',
    current: true,
    rows: [
      { slug: '__preview_1', name: 'TruHuddle', short: 'Live chat, a shared team inbox and AI agents for customer support.',
        logo: '', category: 'chatbots', url: 'https://truhuddle.example', plan: 'boost', is_paid: true,
        maker: 'Samuel Ntekob', votes: 27, rank: 1, badges: ['BOOST'] },
      { slug: '__preview_2', name: 'Refund Score', short: 'A Trustpilot alternative for SaaS, courses and directories.',
        logo: '', category: 'finance', url: 'https://refundscore.example', plan: 'featured', is_paid: true,
        maker: 'Tom Baker', votes: 16, rank: 2, badges: ['FEATURED'] },
      { slug: '__preview_3', name: 'Healthy Raho', short: '健康、饮食、瑜伽和阿育吠陀的可靠信息。',
        logo: '', category: 'health', url: 'https://healthyraho.example', maker: 'HealthyRaho',
        votes: 9, rank: 3, badges: [] },
    ],
  },
]
const isPreview = computed(() => import.meta.dev && realFeed.value === 0)
const groups = computed(() => (isPreview.value ? PREVIEW_GROUPS : weekGroups.value))
const boardLabel = centsLabel(adPriceCents('board', 1))
const boostQuote = computed(() => effectiveQuote('listing', 'boost'))
const sidebarQuote = computed(() => effectiveQuote('sidebar', '1'))

// Real booked ads (if any) drive the rail; empty slots show an honest placeholder.
const { sidebar: bookedSidebar, board: bookedBoard, app: bookedApp } = await useAds()
const adsTo = computed(() => `${localePath('/sponsor')}`)
const bookSidebarTo = computed(() => `${localePath('/book-ad')}?slot=sidebar&weeks=1`)

const boostTo = computed(() => `${localePath('/submit')}?plan=boost`)
const boardAdTo = computed(() => `${localePath('/book-ad')}?slot=board&weeks=1`)

/**
 * Where the sponsored row sits in the feed: after third place, the same rule
 * the /weekly table follows and the same sentence the slot is sold with.
 * `groups` holds one week, so the first group is the feed on screen.
 */
const adAnchor = computed(() => adAfterRank(groups.value[0]?.rows.length ?? 0))

/** Copy for the empty slot. The price comes from the pricing table, not here. */
const adPitch = computed(() =>
  pick(
    `榜单前三下方 · 整周展示 · ${boardLabel}/周 · 每周仅一位`,
    `Under the top 3, all week · ${boardLabel} / week · one slot per week`,
  ),
)

/** Homepage hero: paste a URL → prefill the submit draft in one step. */
const heroUrl = ref('')
function launchFromHero(plan: 'free' | 'boost' = 'boost') {
  const target = `${localePath('/submit')}?plan=${plan}`
  let value = heroUrl.value.trim()
  if (!value) {
    navigateTo(target)
    return
  }
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`
  try {
    // Validate before navigating so garbage never reaches the draft step.
    const parsed = new URL(value)
    if (!parsed.hostname.includes('.')) throw new Error('bad host')
    navigateTo(`${target}&url=${encodeURIComponent(parsed.toString())}`)
  } catch {
    navigateTo(target)
  }
}

function categoryName(slug: string): string {
  const found = categoryBySlug(slug, liveCategories.value)
  return found ? localizeCategory(found, lang.value).name : ''
}

/** Bare hostname for the compact domain line, no scheme or trailing slash. */
function hostOf(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const faq = computed(() => [
  { q: pick('如何对比工具？', 'How can I compare tools?'), a: pick('按分类找到同类软件，打开产品页查看功能、适用场景和公开价格。', 'Choose a category, then open a product to review its features, use cases and published pricing.') },
  { q: pick('如何找到本周发布的产品？', 'Which products launched this week?'), a: pick('使用顶部的周次选择器，按上线时间查找新产品。', 'Choose a week above the feed to see the software published during that period.') },
])

const searchOpen = useState('directory-search-open', () => false)
const offer = ref<{ show: () => void }>()
const saleOpen = ref(false)
let expiry: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  const now = Date.now()
  saleOpen.value = bundleActive(now)
  if (saleOpen.value) expiry = setTimeout(() => { saleOpen.value = false }, LAUNCH_BUNDLE.endsAt - now)
})
onBeforeUnmount(() => clearTimeout(expiry))

const navigation = computed(() => [
  { title: pick('探索', 'Explore'), items: [
    { path: '/', icon: 'calendar', label: pick('每周发布', 'Launch weeks') },
    { path: '/products', icon: 'layout-grid', label: pick('产品目录', 'Products') },
    { path: '/apps', icon: 'shapes', label: pick('应用目录', 'Apps') },
    { path: '/categories', icon: 'compass', label: pick('分类', 'Categories') },
    { path: '/weekly', icon: 'trophy', label: pick('周榜', 'Weekly winners') },
    { path: '/tools', icon: 'gauge', label: pick('工具', 'Tools') },
    { path: '/pricing', icon: 'credit-card', label: pick('定价', 'Pricing') },
    { path: '/sponsor', icon: 'megaphone', label: pick('广告投放', 'Advertise') },
  ] },
  { title: pick('我的工作区', 'Your workspace'), items: [
    { path: '/submit', icon: 'plus', label: pick('提交产品', 'Submit a product') },
    { path: '/settings/submissions', icon: 'inbox', label: pick('我的提交', 'My submissions') },
  ] },
])

useSeo({
  title: computed(() => pick('DirTool | AI 工具与软件产品发布目录', 'DirTool | AI & Software Directory for SaaS and Apps')),
  description: computed(() => pick(
    `在 DirTool 发现新发布的 AI 工具、SaaS 和移动应用，比较核心功能、定价和同类产品。`,
    `Discover AI tools, SaaS and mobile apps on DirTool. Compare features and pricing, and browse this week’s software launches.`,
  )),
})

/** Rows the page is actually showing, minus the dev-only preview fixtures. */
const boardEntries = computed(() =>
  groups.value
    .flatMap((group) => group.rows)
    .filter((row) => !row.slug.startsWith('__preview_'))
    .map((row) => ({ name: row.name, path: `/products/${row.slug}` })),
)

type SchemaScript = { type: 'application/ld+json'; innerHTML: string }

const schemaScripts = computed<SchemaScript[]>(() => {
  const list: SchemaScript[] = [
    // First, and unconditional: the site's own identity. It is the only block
    // on the site that describes the publisher rather than a page, and it is
    // what a search engine reads to print "DirTool" above a result.
    {
      type: 'application/ld+json',
      innerHTML: schemaJson(
        siteEntitySchema({
          name: SCHEMA_SITE_NAME,
          description: pick('发现并发布 AI 工具、SaaS 和移动应用的专业软件目录。', 'An AI and software directory for discovering and launching SaaS products, AI tools and mobile apps.'),
          url: `${SCHEMA_SITE}/`,
          // The 128px square the site already serves. Google wants at least
          // 112px, and a logo that 404s is worse than none.
          logo: `${SCHEMA_SITE}/assets/img/brand/logo.png`,
          sameAs: [SOCIAL_X_URL],
          email: CONTACT_EMAIL,
        }),
      ),
    },
    {
      type: 'application/ld+json',
      innerHTML: schemaJson(
        faqPageSchema(faq.value.map((item) => ({ question: item.q, answer: item.a }))),
      ),
    },
  ]
  // An empty ItemList says nothing and is not worth shipping.
  if (boardEntries.value.length) {
    list.push({
      type: 'application/ld+json',
      innerHTML: schemaJson(
        itemListSchema(
          groups.value[0]?.label || pick('新品发布', 'Product launches'),
          boardEntries.value,
        ),
      ),
    })
  }
  return list
})

useHead({ script: schemaScripts })
</script>

<template>
  <div class="launch-layout">
    <HomeLaunchOffer ref="offer" />
    <aside class="launch-nav" :aria-label="pick('主导航', 'Primary navigation')">
      <button type="button" class="launch-search" @click="searchOpen = true">
        <Icon name="search" :size="17" /> {{ pick('搜索产品', 'Search products') }} <kbd>⌘ K</kbd>
      </button>
      <HomeAppAdCard v-if="bookedApp" class="app-hero-desktop" variant="hero" :ad="bookedApp" />
      <nav v-for="section in navigation" :key="section.title" :aria-label="section.title">
        <p class="rail-label">{{ section.title }}</p>
        <NuxtLink v-for="item in section.items" :key="item.path" :to="localePath(item.path)">
          <Icon :name="item.icon" :size="18" />{{ item.label }}
        </NuxtLink>
      </nav>
      <div class="fast-card">
        <h2><Icon name="sparkles" :size="17" />{{ pick('极速收录', 'Fast-Track') }}</h2>
        <p>{{ pick('发布独立产品页，一次付费，无需续订。', 'Publish your product page instantly. Pay once, no renewals.') }}</p>
        <NuxtLink :to="boostTo">{{ pick('立即上线', 'Launch now') }} · {{ boostQuote.priceLabel }} ↗</NuxtLink>
      </div>
      <BillboardRail v-if="billboardLeft.length" :cells="billboardLeft" :product-slugs="billboardProductSlugs" side="left" />
      <HomeAppAdCard v-if="bookedApp" :ad="bookedApp" />
    </aside>

    <div class="launch-main">
      <WeekSwitcher v-if="activeWeekId" :active-id="activeWeekId" :weeks="availableWeeks" />
      <section class="hero-launch" aria-labelledby="launch-heading">
        <h1 id="launch-heading" class="hero-launch__title">
          {{ pick('发现 AI 工具和软件。', 'Discover AI Tools and Software.') }}
          <span>{{ pick('比较功能和定价。', 'Compare features and pricing.') }}</span>
        </h1>
        <p class="hero-launch__sub">{{ pick('浏览本周新品，或提交你开发的 SaaS、AI 工具和移动应用。', 'Explore this week’s launches or submit your own SaaS, AI tool or mobile app.') }}</p>
        <form class="hero-launch__form" @submit.prevent="launchFromHero()">
          <label class="sr-only" for="hero-url">{{ pick('产品或应用商店网址（选填）', 'Website or app store URL (optional)') }}</label>
          <Icon name="link" :size="17" />
          <input id="hero-url" v-model="heroUrl" type="text" inputmode="url" autocomplete="url"
            :placeholder="pick('粘贴产品或应用商店网址（选填）', 'Website or app store URL')">
          <button class="hero-launch__btn" type="submit" :aria-label="pick(`立即提交（${boostQuote.priceLabel}）`, `Submit Product (${boostQuote.priceLabel})`)">
            {{ pick('立即提交', 'Instant listing') }} · {{ boostQuote.priceLabel }} <Icon name="arrow-up-right" :size="15" />
          </button>
        </form>
        <div class="hero-links">
          <button class="hero-launch__free" type="button" @click="launchFromHero('free')">
            {{ pick('免费标准提交', 'Free Standard Submission') }}
          </button>
          <button v-if="saleOpen" class="hero-sale" type="button" @click="offer?.show()">
            <Icon name="sparkles" :size="15" />{{ pick('新年组合优惠', 'New Year offer') }} ↗
          </button>
        </div>
      </section>
      <NuxtLink v-if="sampleListing" class="sample-listing" :to="localePath('/products/' + sampleListing.slug)">
        <span class="sample-icon">
          <ToolLogo :key="sampleListing.slug" :logo="sampleListing.logo" :name="sampleListing.name" :size="52" decorative />
        </span>
        <span class="sample-copy">
          <span class="text-xs text-muted-foreground">{{ pick('产品页实览', 'Product page preview') }}</span>
          <strong>{{ sampleListing.name }}</strong>
          <span class="line-clamp-2 text-sm">{{ sampleListing.short }}</span>
          <span class="text-sm font-medium text-primary">{{ pick('查看完整产品页', 'Explore the full listing') }} ↗</span>
        </span>
        <img v-if="previewShot && failedPreview !== previewShot" :src="previewShot" class="sample-shot"
          alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="failedPreview = previewShot">
      </NuxtLink>
      <HomeAppAdCard v-if="bookedApp" class="app-hero-mobile" variant="hero" :ad="bookedApp" />
      <BillboardRail v-if="liveBillboards.length" class="bb-rail--stack" :cells="liveBillboards" :product-slugs="billboardProductSlugs" side="stack" />

      <section class="launch-feed" aria-labelledby="just-launched-title">
        <div class="feed-heading">
          <h2 id="just-launched-title">{{ pick('新品发布', 'Just launched') }}</h2>
          <NuxtLink :to="localePath('/products')">{{ pick('全部产品', 'All products') }} ↗</NuxtLink>
        </div>
        <WeeklyPulse />
        <template v-for="group in groups" :key="group.id">
          <div class="pb-week-head">
            <h3>{{ group.label }}</h3>
            <span v-if="!isPreview" class="week-volume">
              {{ isZh ? realFeed + ' 个产品 · ' + weekVotes + ' 票' : realFeed + ' ' + englishCount(realFeed, 'launch', 'launches') + ' · ' + weekVotes + ' ' + englishCount(weekVotes, 'upvote') }}
            </span>
            <span v-if="group.current" class="pb-week-head__live">{{ pick('实时', 'LIVE') }}</span>
          </div>
          <ol class="home-feed">
            <template v-for="row in group.rows" :key="row.slug">
              <li
                class="pb-row"
                :class="{
                  'pb-row--featured': row.badges.length > 0,
                  'pb-row--podium': group.current && row.rank <= 3,
                }"
              >
                <span class="pb-row__rank" :class="`is-${row.rank}`">
                  <em>{{ row.rank }}</em>
                </span>
                <component
                  :is="isPreview ? 'span' : NuxtLink"
                  class="pb-row__link"
                  :to="isPreview ? undefined : localePath(`/products/${row.slug}`)"
                >
                  <span class="pb-row__logo">
                    <!-- The row's only crown: rank already reads gold/silver/bronze. -->
                    <span v-if="row.badges.length" class="pb-row__logo-crown">
                      <PaidCrown />
                    </span>
                    <ToolLogo :logo="row.logo" :name="row.name" :size="56" decorative />
                  </span>
                  <span class="pb-row__body">
                    <strong class="pb-row__title">
                      {{ row.name }}
                      <em v-for="badge in row.badges" :key="badge" class="pb-row__badge">{{ badge }}</em>
                    </strong>
                    <span class="pb-row__desc">{{ row.short }}</span>
                    <span class="pb-row__meta">
                      <em v-if="row.url" class="pb-row__domain"><Icon name="globe" :size="12" /> {{ hostOf(row.url) }}</em>
                      <em v-if="categoryName(row.category)" class="pb-row__cat"><Icon name="shapes" :size="12" /> {{ categoryName(row.category) }}</em>
                      <em v-if="row.maker" class="pb-row__maker">{{ isZh ? '由' : 'by' }} {{ row.maker }}</em>
                    </span>
                  </span>
                </component>
                <NuxtLink v-if="!isPreview" class="pb-row__visit" :to="localePath(`/products/${row.slug}`)" :aria-label="pick('查看产品', 'View product')">↗</NuxtLink>
                <span v-else class="pb-row__visit pb-row__visit--static" aria-hidden="true">↗</span>
                <VoteButton v-if="!isPreview" stack :slug="row.slug" :votes="row.votes" />
                <span v-else class="pb-row__vote-static" :class="{ 'pb-row__vote-static--featured': row.badges.length > 0 }">
                  <Icon name="arrow-up" />
                  <b>{{ row.votes }}</b>
                </span>
              </li>

              <li
                v-if="adAnchor > 0 && row.rank === adAnchor"
                class="pb-row pb-row--ad"
                :class="{ 'pb-row--ad-open': !bookedBoard }"
              >
                <a
                  v-if="bookedBoard"
                  class="pb-row__link"
                  :data-dirtool-ad="bookedBoard.id" :href="bookedBoard.url"
                  target="_blank"
                  rel="sponsored nofollow noopener"
                >
                  <span class="pb-row__logo">
                    <ToolLogo :logo="bookedBoard.logo" :name="bookedBoard.name" :size="56" decorative />
                  </span>
                  <span class="pb-row__body">
                    <strong class="pb-row__title">
                      {{ bookedBoard.name }}
                      <em class="pb-row__badge pb-row__badge--ad">{{ pick('赞助', 'SPONSORED') }}</em>
                    </strong>
                    <span class="pb-row__desc">{{ bookedBoard.headline }}</span>
                    <span class="pb-row__meta">
                      <em class="pb-row__domain"><Icon name="globe" :size="12" /> {{ hostOf(bookedBoard.url) }}</em>
                    </span>
                  </span>
                </a>
                <NuxtLink v-else class="pb-row__link" :to="boardAdTo">
                  <span class="pb-row__logo pb-row__logo--ad" aria-hidden="true"><Icon name="megaphone" :size="22" /></span>
                  <span class="pb-row__body">
                    <strong class="pb-row__title">
                      {{ pick('你的广告在这里', 'Your ad here') }}
                      <em class="pb-row__badge pb-row__badge--ad">{{ pick('赞助位', 'SPONSORED') }}</em>
                    </strong>
                    <span class="pb-row__desc">{{ adPitch }}</span>
                  </span>
                </NuxtLink>
                <span v-if="bookedBoard" class="pb-row__visit pb-row__visit--static" aria-hidden="true">↗</span>
                <NuxtLink v-else class="pb-row__ad-cta" :to="boardAdTo">
                  {{ pick('预订此位', 'Book this spot') }} →
                </NuxtLink>
              </li>
            </template>
          </ol>
        </template>
        <p v-if="isPreview" class="pb-preview-note">
          {{ pick('预览示例：本地无投票数据，以下为开发模式示例行（生产不会显示）。', 'Preview sample: no local votes. These sample rows are dev-only and never ship.') }}
        </p>
        <p v-if="!groups.length" class="home-feed__empty">
          {{ pick('榜上还没有票。', 'No votes on the board yet.') }}
          <NuxtLink :to="localePath('/submit')">{{ pick('提交产品', 'Submit a product') }}</NuxtLink>
        </p>
      </section>

      <details class="home-info">
        <summary><h2>{{ pick('常见问题', 'Frequently Asked Questions') }}</h2></summary>
        <article v-for="item in faq" :key="item.q">
          <h3>{{ item.q }}</h3>
          <p>{{ item.a }}</p>
        </article>
      </details>
    </div>

    <aside class="launch-rail" :aria-label="pick('赞助和推荐', 'Sponsors and recommendations')">
      <div class="rail-head">
        <h2>{{ pick('广告位', 'Advertise') }}</h2>
        <NuxtLink :to="adsTo">{{ pick('全部广告位', 'All placements') }} ↗</NuxtLink>
      </div>
      <a v-if="bookedSidebar" class="rail-ad rail-ad--booked" :data-dirtool-ad="bookedSidebar.id" :href="bookedSidebar.url" target="_blank" rel="sponsored nofollow noopener">
        <span class="rail-label">{{ pick('赞助', 'Sponsored') }}</span>
        <ToolLogo :logo="bookedSidebar.logo" :name="bookedSidebar.name" :size="44" decorative />
        <strong>{{ bookedSidebar.name }} ↗</strong>
        <span>{{ bookedSidebar.headline }}</span>
      </a>
      <NuxtLink v-else class="rail-ad" :to="bookSidebarTo">
        <span class="rail-plus"><Icon name="megaphone" :size="18" /></span>
        <strong>{{ pick('在这里展示你的产品', 'Your product here') }}</strong>
        <span>{{ pick('首页侧栏独家广告', 'Exclusive sidebar placement') }}</span>
        <p>{{ pick('首页和新品页展示你的标志和宣传语。每周只展示一个品牌。', 'Show your logo and headline on the homepage and Just Added. One brand per week.') }}</p>
        <span class="rail-rate"><strong>{{ sidebarQuote.priceLabel }}</strong> {{ pick('/ 周', '/ week') }}
          <b>{{ pick('查看档期', 'See weeks') }} ↗</b>
        </span>
      </NuxtLink>
      <BillboardRail v-if="billboardRight.length" :cells="billboardRight" :product-slugs="billboardProductSlugs" side="right" />
      <section v-if="lastWeekTop3.length" class="pb-top3" aria-labelledby="pb-top3-title">
        <div class="pb-top3__head">
          <h2 id="pb-top3-title"><Icon name="trophy" :size="16" /> {{ pick('上周前三', "Last week's top 3") }}</h2>
          <NuxtLink :to="localePath('/weekly')">{{ pick('查看全部', 'See all') }} ›</NuxtLink>
        </div>
        <ol class="pb-top3__list">
          <li v-for="row in lastWeekTop3" :key="row.slug">
            <span class="podium-rank">{{ row.rank === 1 ? pick('周榜第 1 名', '#1 last week') : '#' + row.rank }}</span>
            <NuxtLink class="pb-top3__body" :to="localePath(`/products/${row.slug}`)">
              <ToolLogo :logo="row.logo" :name="row.name" :size="36" decorative />
              <strong>{{ row.name }}</strong>
              <em v-if="row.rank === 1">{{ row.short }}</em>
            </NuxtLink>
            <span class="pb-top3__votes"><b>{{ row.votes }}</b> {{ pick('票', 'upvotes') }}</span>
          </li>
        </ol>
      </section>

      <section v-if="featuredPool.length" class="rail-list">
        <h2>{{ pick('精选产品', 'Featured products') }}</h2>
        <NuxtLink v-for="tool in featuredPool.slice(0, 5)" :key="tool.slug" :to="localePath('/products/' + tool.slug)">
          <ToolLogo :logo="tool.logo" :name="tool.name" :size="34" decorative />
          <span><strong>{{ tool.name }}</strong><small>{{ tool.short }}</small></span>
        </NuxtLink>
      </section>
      <section v-if="homeApps.length" class="rail-list">
        <div class="rail-head">
          <h2>{{ pick('应用精选', 'Discover apps') }}</h2>
          <NuxtLink :to="localePath('/apps')">{{ pick('全部应用', 'All apps') }} ↗</NuxtLink>
        </div>
        <NuxtLink v-for="app in homeApps" :key="app.slug" :to="localePath('/apps/' + app.slug)">
          <ToolLogo :logo="app.logo" :name="app.name" :size="34" decorative />
          <span><strong>{{ app.name }}</strong><small>{{ app.short }}</small></span>
        </NuxtLink>
      </section>
      <HomeAppAdCard v-if="bookedApp" :ad="bookedApp" />
      <NuxtLink class="rail-count" :to="localePath('/products')">
        {{ isZh ? '共收录 ' + all.length + ' 个产品' : all.length + ' ' + englishCount(all.length, 'product') + ' listed' }}
      </NuxtLink>
    </aside>
  </div>
</template>

<style scoped>

.launch-layout { --dots: 2px dotted #d1d3db; --ink: #0b0b0d; --grey: var(--muted-foreground); display: grid; grid-template-columns: var(--home-left) minmax(0,1fr) var(--home-right); align-items: start; margin-inline: auto; max-width: var(--home-width); color: var(--foreground); }
.launch-layout button { cursor: pointer; }
.launch-layout a { text-decoration: none; }
.launch-layout :focus-visible:not(dialog) { outline: 3px solid #e87a43; outline-offset: 2px; }
.launch-nav,.launch-rail { position: sticky; top: 0; min-width: 0; max-height: 100dvh; margin-top: calc(0px - var(--home-head)); padding: 15px 18px 24px; overflow-y: auto; scrollbar-width: none; }
.launch-main { min-width: 0; padding: 0 20px 28px; border-inline: var(--dots); }
.launch-nav nav { margin-top: 22px; }
.launch-search,.launch-nav nav a { display: flex; align-items: center; gap: 10px; padding: 9px 10px; color: inherit; font-size: 14px; line-height: 1.35; border-radius: 9px; }
.launch-nav nav a + a { margin-top: 2px; }
.launch-nav nav a svg { color: var(--grey); }
.launch-nav nav a:hover, .launch-nav nav a.router-link-exact-active, .launch-search:hover { background: var(--muted,#f5f5f6); }
.launch-nav nav a.router-link-exact-active { font-weight: 640; }
.launch-search { width: 100%; background: transparent; color: var(--grey); border: 1px solid var(--border); box-shadow: 0 2px 5px #00000007; font-size: 13px; gap: 6px; }
.launch-search kbd { margin-left: auto; font: 11px ui-monospace,monospace; border: 1px solid var(--border); border-radius: 5px; padding: 2px 4px; white-space: nowrap; }
.rail-label { margin: 0 10px 7px; font-size: 11px; font-weight: 680; letter-spacing: .06em; text-transform: uppercase; color: var(--grey); }
.fast-card { margin: 24px 0 18px; padding: 16px; border: var(--dots); border-radius: 13px; background: #eef8f3; color: #111714; }
.fast-card h2,.rail-head h2,.rail-list h2,.pb-top3__head h2 { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 660; margin: 0; letter-spacing: -.02em; }
.fast-card p,.rail-ad p { margin: 12px 0 18px; font-size: 13px; line-height: 1.6; color: #454549; }
.fast-card a,.hero-launch__btn,.rail-rate b { display: flex; gap: 6px; align-items: center; justify-content: center; border-radius: 8px; padding: 10px 14px; background: var(--ink); color: white; font-size: 13px; font-weight: 620; line-height: 1.3; }
.fast-card a:hover,.hero-launch__btn:hover,.rail-ad:hover b { background: #323236; }
.launch-main :deep(.ws) { border: 0; border-top: 1px solid var(--border); border-radius: 0; padding: 10px 0; margin-bottom: 10px; }
.sample-copy { display: grid; gap: 4px; min-width: 0; flex: 1; }
.sample-icon { flex: none; }
.sample-icon :deep(img), .sample-icon :deep(.tool-logo__initial) { width: 52px; height: 52px; object-fit: contain; border-radius: 12px; }
.sample-shot { width: 27%; max-width: 184px; aspect-ratio: 16/10; border: 1px solid var(--border); border-radius: 9px; object-fit: cover; object-position: top; }
@media (max-width: 580px) { .sample-shot { display: none; } }
.sample-listing { display: flex; align-items: center; gap: 16px; padding: 16px 18px; margin: 12px 0; border-inline-start: 3px solid #c85412; background: var(--muted); border-radius: 6px; overflow-wrap: anywhere; }
.hero-launch { padding: 16px 18px 11px; border: var(--dots); border-radius: 13px; text-align: left; }
.hero-launch__title { max-width: none; margin: 0; font-size: clamp(16px,1.4vw,20px); line-height: 1.32; letter-spacing: -.035em; font-weight: 710; text-wrap: balance; }
.hero-launch__title span { display: block; }
.hero-launch__sub { margin: 6px 0 13px; font-size: 13px; line-height: 1.45; color: var(--grey); }
.hero-launch__form { display: flex; align-items: center; gap: 8px; padding: 4px 4px 4px 11px; background: var(--muted,#f9f9fa); border: 1px solid var(--border); border-radius: 10px; color: var(--grey); }
.hero-launch__form:focus-within { border-color: #898995; }
.hero-launch__form input { flex: 1; width: 0; min-width: 0; border: 0; background: transparent; padding: 6px 0; font-size: 14px; color: var(--foreground); outline: none; }
.hero-launch__btn { border: 0; padding: 9px 13px; }
.hero-links,.rail-head,.feed-heading,.pb-top3__head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; }
.hero-links { border-top: 1px solid var(--border); margin-top: 12px; padding-top: 6px; }
.hero-links button { background: transparent; border: 0; padding: 5px 0; color: inherit; font-size: 12px; font-weight: 560; }
.hero-links .hero-sale { display: inline-flex; align-items: center; gap: 5px; color: #b74210; }
.hero-links button:hover,.rail-head a:hover,.feed-heading a:hover,.rail-list > a:hover { text-decoration: underline; }
.rail-head a,.feed-heading a,.rail-count,.pb-top3__head a { color: var(--grey); font-size: 12px; }
.feed-heading { margin: 19px 0 12px; }
.feed-heading h2 { margin: 0; font-size: 19px; font-weight: 700; letter-spacing: -.035em; }
.launch-feed :deep(.pb-strip) { border: var(--dots); border-radius: 12px; margin: 0 0 13px; }
.launch-feed :deep(.pb-strip__main) { display: grid; grid-template-columns: auto minmax(0,1fr); padding: 12px; gap: 2px 9px; }
.launch-feed :deep(.pb-strip__main-top) { grid-column: 1/-1; }
.launch-feed :deep(.pb-strip__big) { font-size: 27px; margin: 0; align-self: end; }
.launch-feed :deep(.pb-strip__hint) { grid-column: 1; margin: 0; font-size: 10px; }
.launch-feed :deep(.pb-strip__spark),.launch-feed :deep(.pb-strip__spark-empty) { grid-column: 2; grid-row: 2/4; height: 49px; padding: 0; margin: 0; }
.launch-feed :deep(.pb-strip__axis) { display: none; }
.launch-feed :deep(.pb-strip__col) { padding: 10px 5px; }
.launch-feed :deep(.pb-strip__col b) { font-size: 22px; }
.launch-feed :deep(.pb-strip__col span) { font-size: 12px; }
.launch-feed :deep(.pb-strip__col small) { display: none; }
.launch-rail > .rail-head { min-height: 36px; margin-bottom: 13px; }
.launch-rail .rail-ad { display: block; padding: 16px; margin: 0 0 24px; border: var(--dots); border-radius: 13px; background: var(--card,white); font-size: 12px; color: var(--grey); overflow-wrap: anywhere; }
.rail-ad strong { font-size: 14px; color: var(--foreground); display: block; }
.rail-plus { display: grid; place-items: center; float: left; margin: 0 10px 5px 0; width: 36px; height: 36px; border: 1px solid var(--border); border-radius: 9px; background: var(--muted); color: var(--foreground); }
.rail-ad p { clear: both; padding-top: 5px; color: inherit; }
.rail-rate { display: flex; align-items: center; gap: 4px; padding-top: 14px; border-top: 1px solid var(--border); flex-wrap: wrap; }
.rail-rate strong { font-size: 18px; }
.rail-rate b { margin-left: auto; font-size: 12px; padding: 9px 11px; }
.rail-ad--booked .rail-label { display: block; margin: 0 0 12px; }
.pb-top3,.rail-list { margin-bottom: 22px; }
.pb-top3__head h2 svg { color: #d99400; }
.pb-top3__list { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 8px; margin: 14px 0 0; padding: 9px; border: var(--dots); border-radius: 14px; list-style: none; }
.pb-top3__list li { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 12px 7px; border: 1px solid #dbdbdf; border-radius: 12px; background: linear-gradient(#f5f5f7,white); color: #17171a; }
.pb-top3__list li:first-child { grid-column: 1/-1; align-items: stretch; border-color: #ffda8b; background: linear-gradient(160deg,#fff1cb,white); padding: 13px; }
.pb-top3__list li:nth-child(3) { border-color: #efd2bf; background: linear-gradient(#fff1e8,white); }
.pb-top3__body { min-width: 0; width: 100%; display: grid; justify-items: center; gap: 5px; color: inherit; }
.pb-top3__body strong,.pb-top3__body em,.rail-list strong,.rail-list small { display: block; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.pb-top3__body strong { text-align: center; }
.pb-top3__list li:first-child a { grid-template-columns: 40px minmax(0,1fr); justify-items: start; align-items: center; }
.pb-top3__list li:first-child strong { font-size: 15px; text-align: left; }
.pb-top3__body em { grid-column: 1/-1; font-size: 12px; font-style: normal; color: #676772; }
.podium-rank { color: #835000; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .09em; }
.pb-top3__votes { font-size: 11px; }
.rail-list > a { display: flex; align-items: center; gap: 10px; margin-top: 13px; color: inherit; }
.rail-list > a span { min-width: 0; }
.rail-list small { color: var(--grey); font-size: 12px; }
.home-info { margin-top: 18px; font-size: 14px; line-height: 1.6; border-top: 1px solid var(--border); padding-top: 16px; }
.home-info summary { cursor: pointer; }
.home-info h2 { display: inline; font-size: 16px; font-weight: 650; }
.home-info h3 { margin: 18px 0 3px; font-weight: 640; }
.home-info p { color: var(--grey); margin: 0 0 8px; }
.pb-week-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 12px 0;
  flex-wrap: wrap;
}
.week-volume { margin-left: auto; font-size: 12px; color: var(--grey); }
.pb-week-head h3 { margin: 0; font-weight: 540; color: var(--grey); font-size: 13px; }
.pb-week-head__live {
  padding: 2px 8px;
  border-radius: 9999px;
  background: #e7f6ec;
  color: #0b7a3b;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.06em;
}
.pb-row {
  position: relative;
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) 34px auto;
  align-items: center;
  gap: 12px;
  padding: 12px 4px;
  border-bottom: 1px solid #eceef2;
  background: transparent;
}
.pb-row__logo--ad {
  align-items: center;
  justify-content: center;
  background: #fff5d6;
  border: 1px solid #f0d79a;
  border-radius: 10px;
  font-size: 24px;
  line-height: 1;
}
/* Neutral, not gold: the row is an ad, not a paid listing. */
.pb-row__badge--ad {
  background: #eef0f3 !important;
  border-color: #dfe3e9 !important;
  color: #5b6470 !important;
  box-shadow: none !important;
  text-shadow: none !important;
}
.pb-row__badge--ad::before { content: none !important; }
/* Above the row's stretched link, or the CTA would open the pricing page as
   part of the row instead of being the button it looks like. */
.pb-row__ad-cta {
  position: relative;
  z-index: 1;
  flex: none;
  white-space: nowrap;
  padding: 9px 14px;
  border-radius: 10px;
  background: #f5b426;
  color: #4a3400;
  font-size: 12.5px;
  font-weight: 800;
  text-decoration: none;
}
.pb-row__ad-cta:hover { background: #eda01a; }
.pb-row__rank {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.pb-row__rank em {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #eef0f3;
  color: #6b7280;
  font-style: normal;
  font-weight: 800;
  font-size: 15px;
}
.pb-row__rank.is-1 em { background: #f5b426; color: #4a3400; }
.pb-row__rank.is-2 em { background: #c9ced6; color: #2a2d33; }
.pb-row__rank.is-3 em { background: #e0b48a; color: #3a2a1a; }
.pb-row__link {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  text-decoration: none;
  color: inherit;
}
a.pb-row__link::after {
  content: '';
  position: absolute;
  inset: 0;
}
.pb-row__logo {
  position: relative;
  flex: none;
  display: inline-flex;
  /* No plate, no ring. Every catalogue logo is an opaque tile with its own
     background, so the white box plus grey border framed all of them in the
     same square and flattened them into identical blocks. The icon is the
     mark; the rounding lives on the image so it cannot clip the crown.
     Explicit box: a listing with no icon falls back to a monogram, and a
     shrink-to-fit wrapper collapsed that to the width of one letter. */
  width: 56px;
  height: 56px;
  border-radius: 10px;
  transition: transform .3s cubic-bezier(.22, .61, .36, 1);
}
.pb-row__logo :deep(img) {
  display: block;
  width: 56px;
  height: 56px;
  /* `contain`, not `cover`: some brand marks are SVG with a non-square ratio
     and stretching them would distort the logo. */
  object-fit: contain;
  border-radius: 10px;
}
.pb-row__logo :deep(.tool-logo__initial) {
  background: #f2f3f5;
  border-radius: 10px;
}
.pb-row__logo-crown {
  position: absolute;
  /* Perched on the logo's top edge, pivoting on its own bottom edge so the tilt
     reads as "set down at an angle" rather than "rotated in place".
     22px on a 56px tile: the catalogue icons are glyphs with generous internal
     padding, so a crown sized to the tile covers the mark itself — at 28px the
     "R" of Refund Score disappeared behind it.
     Explicit box — the SVG inside is `100%` and would otherwise collapse. */
  top: -13px;
  left: 50%;
  width: 22px;
  height: 17px;
  transform: translateX(-50%) rotate(-14deg);
  transform-origin: 50% 100%;
  pointer-events: none;
}
.pb-row__body { min-width: 0; display: block; }
.pb-row__title {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 16px;
}
.pb-row__badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-style: normal;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.05em;
  padding: 3px 9px 3px 7px;
  border-radius: 999px;
  color: #4a3200;
  /* Minted, not printed: a warm face, a light lip on top, a dark lip below and
     a hairline of shadow under it. Flat gold on a gold row read as a label. */
  background: linear-gradient(180deg, #ffeaab 0%, #ffcb40 40%, #eda01a 62%, #d88a05 100%);
  border: 1px solid #c07a00;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    inset 0 -1px 0 rgba(150, 90, 0, 0.35),
    0 1px 2px rgba(140, 90, 0, 0.3);
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.55);
}
/* The paid pill is a promise ("this row is promoted"), so it reads as a badge
   rather than as a category label — same shape as the one on the pricing page. */
.pb-row__badge::before {
  content: '↑';
  font-size: 10px;
  line-height: 1;
}
.pb-row__desc {
  display: block;
  margin-top: 4px;
  font-size: 13px;
  color: #4b5563;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pb-row__meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 7px;
}
.pb-row__meta em {
  font-style: normal;
  font-size: 11px;
  color: #6b7280;
}
.pb-row__domain { color: #0b7a3b !important; }
.pb-row__visit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px; height: 30px;
  border-radius: 8px;
  color: #9ca3af;
  text-decoration: none;
  font-size: 16px;
  /* Above the stretched link: it is its own control with its own hover. */
  position: relative;
  z-index: 1;
}
.pb-row__visit:hover { color: var(--primary, #b45309); background: #f5f5f5; }
.pb-row__visit--static { cursor: default; }
.pb-row__vote-static {
  display: inline-flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 54px;
  min-width: 54px;
  padding: 8px 6px;
  border: 1.5px solid #e5e7eb;
  border-radius: 12px;
  background: #f8f9fb;
  color: #6b7280;
}
.pb-row__vote-static--featured {
  background: #f5b426;
  border-color: #e0a020;
  color: #4a3400;
}
.pb-row__vote-static svg {
  display: block;
  flex: none;
  width: 16px;
  height: 16px;
}
.pb-row__vote-static b { font-size: 15px; }
.pb-preview-note {
  margin: 0 0 12px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #fff4d6;
  border: 1px solid #f0d48a;
  color: #8a6100;
  font-size: 12px;
}
/* vote button block — override the generic .vote for this list */
.pb-row :deep(.vote--stack) {
  display: inline-flex;
  flex: none;
  width: 54px;
  min-width: 54px;
  height: auto;
  padding: 8px 6px;
  gap: 2px;
  border: 1.5px solid #e5e7eb;
  border-radius: 12px;
  background: #f8f9fb;
  color: #6b7280;
  line-height: 1.2;
  /* Above the stretched link. Without this the row's overlay covers the vote
     button and every click on it navigates to the product instead of voting —
     the one thing on the row that must not be the row. */
  position: relative;
  z-index: 1;
}
.pb-row :deep(.vote--stack svg) {
  display: block;
  flex: none;
  width: 16px;
  height: 16px;
}
.pb-row--featured :deep(.vote--stack) {
  background: #f5b426;
  color: #4a3400;
  border-color: #e0a020;
}

.home-feed { gap: 12px; margin: 0; list-style: none; padding: 0; min-width: 0; grid-template-columns: minmax(0,1fr); }
.pb-row { padding: 17px 13px; border: 1px solid var(--border); border-radius: 16px; box-shadow: 0 2px 4px #00000008; overflow-wrap: anywhere; }
.pb-row:hover { border-color: #a5a5ad; }
.pb-row--featured { background: linear-gradient(110deg,#fff0c6, #fffbf3 76%,white); border-color: #ffce70; color: #19160f; }
.pb-row--ad { grid-template-columns: minmax(0,1fr) auto; border: 1px dashed #bdbec7; }
.pb-row--ad .pb-row__ad-cta { background: var(--ink); color: white; font-size: 12px; border-radius: 8px; padding: 10px 13px; }
.pb-row__logo--ad { display: grid; place-items: center; border: 1px solid var(--border); background: var(--muted); color: var(--foreground); }
.pb-row__meta em { display: inline-flex; align-items: center; gap: 4px; }
.pb-row__cat { border: 1px solid var(--border); border-radius: 6px; padding: 2px 5px; }
.pb-row .pb-row__domain { color: var(--grey) !important; }
.pb-row__visit { border: 1px solid var(--border); border-radius: 9px; }
.launch-layout .bb-rail--stack,.launch-main .app-hero-mobile { display: none; }
.launch-layout .app-hero-desktop,.launch-layout .app-hero-mobile { margin: 14px 0; min-width: 0; }
.rail-list > a :deep(.tool-logo__initial),.rail-list > a :deep(img),.rail-ad :deep(.tool-logo__initial),.pb-top3__body :deep(.tool-logo__initial) { width: 34px; height: 34px; border-radius: 9px; flex: none; background: var(--muted); }
.rail-list > a > span:last-child { flex: 1; }
.launch-layout .rail-list > a { min-width: 0; }
.launch-main :deep(.ws) { position: sticky; top: var(--home-head); z-index: 12; --primary: var(--foreground); background: var(--background); }
.launch-main :deep(.ws__calendar-btn svg) { width: 17px; height: 17px; }
.launch-main :deep(.ws__month) { display: none; }
.launch-main :deep(.ws__stop.is-reached .ws__track) { background: var(--foreground); height: 2px; }
.launch-main :deep(.ws__stop.is-active .ws__node) { background: white; border: 2px solid #111; box-shadow: 0 0 0 4px #96969b38; }
.launch-main :deep(.ws__stop.is-active .ws__node i) { inset: 3px; }
.launch-main :deep(.ws__stop.is-active .ws__halo) { animation: none; }
.launch-main :deep(.ws__stop.is-reached .ws__num) { color: var(--foreground); }
.launch-main :deep(.ws__num)::before { content: 'W'; }
.launch-main :deep(.ws__ruler-wrap) { mask-image: linear-gradient(to right,transparent,#000 6%,#000 94%,transparent); }
.launch-layout .pb-row--featured .pb-row__desc,.launch-layout .pb-row--featured .pb-row__title { color: #322a1f; }
.launch-layout .pb-row--featured .pb-row__meta em { color: #554a34 !important; }
.launch-layout .pb-row--featured .pb-row__cat { border-color: #ddc38b; }
.launch-layout .pb-row:not(.pb-row--featured) .pb-row__desc { color: var(--grey); }
.launch-layout .pb-row__badge { white-space: nowrap; }
.launch-layout .pb-row__rank em { background: transparent; color: var(--grey); }
.launch-layout .pb-row__rank.is-1 em { background: #fff6dd; border: 1px solid #ffd679; color: #885307; }
.launch-layout .pb-row__rank.is-2 em { background: #f5f5f6; border: 1px solid #d6d6da; color: #65656c; }
.launch-layout .pb-row__rank.is-3 em { background: #ffefe5; border: 1px solid #eec2a8; color: #974512; }

@media (max-width: 1059px) {
  .launch-layout { display: block; max-width: 820px; }
  .launch-nav,.launch-rail > :deep(.bb-rail) { display: none; }
  .launch-main { padding: 0 14px 16px; border: 0; }
  .launch-rail { position: static; max-height: none; margin: 0; padding: 0 14px 16px; }
  .launch-layout .bb-rail--stack { display: grid; }
  .launch-main .app-hero-mobile { display: flex; }
}
@media (max-width: 760px) {
  .launch-feed :deep(.pb-strip__main) { padding: 9px 12px; }
  .launch-feed :deep(.pb-strip__col b) { font-size: 18px; }
  .pb-row { grid-template-columns: 22px minmax(0,1fr) auto; gap: 8px; padding: 13px 9px; }
  .pb-row--ad { grid-template-columns: minmax(0,1fr) auto; }
  .pb-row__visit { display: none; }
  .pb-row__rank em { width: 22px; height: 22px; font-size: 12px; }
  .pb-row__link { gap: 9px; }
  .pb-row__logo,.pb-row__logo :deep(img),.pb-row__logo :deep(.tool-logo__initial) { width: 38px; height: 38px; }
  .pb-row__title { font-size: 14px; gap: 4px; }
  .pb-row__desc { font-size: 12px; }
  .pb-row__meta { gap: 4px; }
  .pb-row__meta .pb-row__maker,.pb-row__meta .pb-row__domain { display: none; }
  .hero-launch { padding: 13px 13px 8px; }
  .hero-launch__form input { font-size: 16px; }
}
@media (max-width: 500px) {
  .launch-main :deep(.ws) { position: relative; top: 0; padding: 5px 0; }
  .launch-main :deep(.ws__ruler-wrap) { padding-top: 0; height: 43px; }
  .hero-launch__form { flex-wrap: wrap; padding: 6px; }
  .hero-launch__form > svg { margin-left: 5px; }
  .hero-launch__btn { width: 100%; min-height: 40px; }
  .hero-links button { font-size: 11.5px; min-height: 32px; }
  .pb-row--ad .pb-row__ad-cta { display: none; }
  .pb-row--ad { grid-template-columns: 1fr; }
  .pb-row--ad .pb-row__desc { white-space: normal; }
}
@media (max-width: 355px) {
  .hero-links button { font-size: 10.5px; }
  .week-volume { margin-left: 0; }
  .hero-links .hero-sale svg { display: none; }
}
</style>
