<script setup lang="ts">
/**
 * /pricing — ProductsBoost-style pricing page, adapted to this site's real SKUs.
 *
 * The competitor's shell is the point: a quiet left rail, a compact centre
 * column, two numbered launch cards, a yellow Boost/featured treatment, a
 * separate Advertise block, "Where each option shows", a two-column Free vs
 * Boost table and a bordered FAQ accordion. Copy follows the competitor where
 * it is true for this site; where it is not (Creem, 30 free spots, weekly
 * Featured spot, badge-unlocked links) the line is rewritten rather than
 * promising something checkout cannot deliver.
 *
 * Prices still come from `effectiveQuote`, the same source checkout uses.
 */
import { EMPTY_AD_AVAILABILITY, openAdWeeks, type AdAvailability } from '~/composables/useAds'
import { campaignActive } from '~~/shared/content/campaign'
import { campaignDeadlineShanghai, centsLabel } from '~~/shared/content/billboard'
import { adPriceCents, bundleActive, LAUNCH_BUNDLE } from '~~/shared/content/pricing'
import { effectiveQuote, type EffectiveQuote } from '~~/shared/utils/pricing-effective'
import { sortWeeklyPlacement } from '~~/shared/utils/board-listing'
import { liveRankingRows } from '~~/shared/utils/archive-rows'
import { pricingFaq } from '~~/shared/content/pricing'
import { tools } from '~~/shared/utils/catalog'
import type { Week } from '~~/shared/types/catalog'

const { lang, pick } = useLang()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { data: pendingFree } = await useFreeReviewCount()
const t = (pair: { en: string; zh: string }) => (lang.value === 'zh' ? pair.zh : pair.en)
const tl = (pair: { en: string[]; zh: string[] }) => (lang.value === 'zh' ? pair.zh : pair.en)

const title = computed(() => {
  const boost = effectiveQuote('listing', 'boost').priceLabel
  return pick(`免费提交，或花 ${boost} 立即上线`, `Submit free or launch now for ${boost}`)
})
const lead = computed(() =>
  pick(
    '一次付费。广告位按周预订。没有订阅，没有自动续费。',
    'One-time payments. Ads are booked per week. Nothing renews.',
  ),
)
/**
 * The visible subheadline is one short sentence, which is far too thin for a
 * search result. The competitor lists every price in its description and gets
 * a longer, more clickable snippet for it; this does the same, and the numbers
 * still come from `effectiveQuote` so a campaign price cannot go stale here.
 */
const metaDescription = computed(() => {
  const price = (id: string) => effectiveQuote('listing', id).priceLabel
  const week = effectiveQuote('sidebar', '1').priceLabel
  return pick(
    `提交一次 ${price('boost')}，包含永久 dofollow。广告位 ${week}/周起。无订阅，不自动续费。`,
    `A submission is ${price('boost')} once and includes a permanent dofollow link. Ads start at ${week} a week. No subscription, nothing renews.`,
  )
})
const promises = computed(() => [
  pick('无订阅', 'No subscription'),
  pick('安全结账', 'Secure checkout'),
  pick('付款成功后即刻上线', 'Applied in seconds'),
])

type PlanView = {
  id: string
  n: string
  name: string
  badge?: string
  description: string
  pricePrefix?: string
  price: string
  unit: string
  original?: string
  limited?: string
  features: string[]
  cta: string
  to: string
  featured?: boolean
}

function submitTo(id: string) {
  return `${localePath('/submit')}?plan=${id}`
}

const freePlan = computed<PlanView>(() => {
  const quote: EffectiveQuote = effectiveQuote('listing', 'free')
  return {
    id: 'free',
    n: '1',
    name: pick('免费提交', 'Free submission'),
    description: pick('加入审核队列，审核通过后上线。', 'Join the review queue. Your page goes live once approved.'),
    limited: pendingFree.value ? pick(`${pendingFree.value} 个免费提交正在等待审核`, `${pendingFree.value} free submissions awaiting review`) : undefined,
    price: quote.priceLabel,
    unit: pick('免费', 'free'),
    features: pick(
      [
        '产品提交和应用提交',
        '站长批准后上线',
        '默认 nofollow',
        '站长可以把外链改成 dofollow',
      ],
      [
        'Product and app submissions',
        'Live when the owner approves it',
        'Nofollow by default',
        'The owner can switch the link to dofollow',
      ],
    ),
    cta: pick('免费提交 ↗', 'Submit free ↗'),
    to: submitTo('free'),
  }
})

const boostPlan = computed<PlanView>(() => {
  const quote: EffectiveQuote = effectiveQuote('listing', 'boost')
  return {
    id: 'boost',
    n: '1',
    name: pick('立即上线', 'Launch now'),
    badge: pick('免排队', 'Skip the queue'),
    description: pick('无需等待人工审核，付款成功即可分享你的产品页。', 'Skip manual review and share your page as soon as payment is confirmed.'),
    price: quote.priceLabel,
    unit: pick('一次性', 'one-time'),
    original: quote.strikeLabel ?? undefined,
    features: pick(
      [
        '付费的产品提交和应用提交同一价格',
        '付款成功后立即上线',
        '永久产品页或应用页',
        '永久 dofollow 反链',
        '一次付清，不是订阅',
      ],
      [
        'Paid product and app submissions use the same price',
        'Live when payment succeeds',
        'Permanent product or app page',
        'Permanent dofollow backlink',
        'One payment, not a subscription',
      ],
    ),
    cta: pick(`立即上线 · ${quote.priceLabel} ↗`, `Launch now · ${quote.priceLabel} ↗`),
    to: submitTo('boost'),
    featured: true,
  }
})

type AdSlot = 'board' | 'sidebar' | 'app'
function booking(slot: AdSlot) {
  const data = liveData.value.slots[slot]
  const first = openAdWeeks(data)[0]
  const to = `${localePath('/book-ad')}?slot=${slot}&weeks=1`
  if (!data.ok || !data.starts.length) return { to }
  if (!first) return { to, limited: pick('近期暂无可订档期', 'No open dates in this window') }
  const date = new Date(first + 'T00:00:00Z')
  const format = (day: Date) => day.toLocaleDateString(lang.value === 'zh' ? 'zh-CN' : 'en-US',
    { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const range = `${format(date)} – ${format(new Date(date.getTime() + 6 * 86400000))}`
  return { to: `${to}&start=${first}`, limited: pick(`最早可订 · ${range}`, `Next opening · ${range}`) }
}

const adPlans = computed<PlanView[]>(() => {
  const boardCents = adPriceCents('board', 1)
  const boardLabel = centsLabel(boardCents)
  const sidebar = effectiveQuote('sidebar', '1')
  return [
    {
      id: 'board',
      n: '2',
      name: pick('发布榜广告', 'Launch board ad'),
      badge: pick('每周 1 个品牌', '1 brand / week'),
      description: pick('前三名下面的一条赞助横幅，每周一个品牌。', 'A sponsored banner under the top 3. One brand per week.'),
      price: boardLabel,
      unit: pick('/ 周', '/ week'),
      features: pick(
        [
          '前三名下面的赞助横幅',
          '同时出现在发布榜和首页',
          '每周只卖给一个品牌',
          '包含 logo、名称、一句话和按钮',
          '周一到周日，不自动续费',
        ],
        [
          'Sponsored banner under the top 3',
          'Shown on the launch board and the homepage',
          'One brand per week',
          'Your logo, name, headline and button',
          'Monday to Sunday, no renewal',
        ],
      ),
      cta: pick(`预订发布榜 · ${boardLabel} ↗`, `Book the board · ${boardLabel} ↗`),
      ...booking('board'),
      featured: true,
    },
    {
      id: 'sidebar',
      n: '3',
      name: pick('右栏广告', 'Right sidebar ad'),
      badge: pick('每周 1 个品牌', '1 brand / week'),
      description: pick('访客浏览首页和最新收录时，在右栏看到你的品牌。', 'Stay in view as visitors browse the homepage and the latest listings.'),
      price: sidebar.priceLabel,
      unit: pick('/ 周', '/ week'),
      original: sidebar.strikeLabel ?? undefined,
      features: pick(
        [
          '首页右侧栏卡片',
          '小屏时移到榜单下方',
          '每周仅展示一个预订品牌',
          '包含 logo、名称、标语与按钮',
          '周一到周日展示 7 天',
        ],
        [
          'Card in the right sidebar on the homepage',
          'Under the board on smaller screens',
          'One booked brand per week',
          'Your logo, name, headline and button',
          'Runs Monday to Sunday',
        ],
      ),
      cta: pick(`预订右栏 · ${sidebar.priceLabel} ↗`, `Book sidebar · ${sidebar.priceLabel} ↗`),
      ...booking('sidebar'),
    },
    {
      id: 'app',
      n: '4',
      name: pick('APP 广告位', 'App showcase'),
      badge: pick('1 个应用 · 3 处展示', '1 app · 3 placements'),
      description: pick('首页三处同时展示你的应用：首屏左栏与榜单左右两栏。', "Your app in three homepage spots at once: the hero rail and both directory rails."),
      price: centsLabel(adPriceCents('app', 1)),
      unit: pick('/ 周', '/ week'),
      features: pick(
        [
          '首屏左栏 + 榜单左右两栏，共三处',
          '卡片形态，含图标、名称与一句话',
          '每周只卖给一个应用',
          '周一到周日展示 7 天',
          '不自动续费',
        ],
        [
          'Hero left rail, plus both directory rails',
          'A card with your icon, name and one line',
          'One app per week',
          'Runs Monday to Sunday',
          'No auto-renewal',
        ],
      ),
      cta: pick(`预订 APP 位 · ${centsLabel(adPriceCents('app', 1))} ↗`, `Book the app slot · ${centsLabel(adPriceCents('app', 1))} ↗`),
      ...booking('app'),
    },
  ]
})

const whereItems = computed(() => [
  { n: '1', title: pick('提交', 'Submission'), body: pick('免费提交等审核，外链默认 nofollow。6.99 美元的提交在付款成功后上线，外链为永久 dofollow。', 'A free submission waits for review and is nofollow. The $6.99 submission goes live when payment succeeds, with a permanent dofollow link.'), spot: '1' },
  { n: '2', title: pick('发布榜广告', 'Launch board ad'), body: pick('前三名下面的一条赞助横幅，每周一个品牌。一周后撤下。', 'A sponsored banner under the top 3. One brand per week. It comes down when the week ends.'), spot: '2' },
  { n: '3', title: pick('右栏广告', 'Right sidebar ad'), body: pick('首页右栏，以及小屏时的榜单下方。一周后撤下。', 'Right sidebar on the homepage, under the board on smaller screens. It comes down when the week ends.'), spot: '3' },
  { n: '4', title: pick('APP 广告位', 'App showcase'), body: pick('首屏左栏与榜单左右两栏。一周后撤下，应用页仍留在站上。', 'The hero left rail plus both directory rails. The ad comes down after the week; the app page stays.'), spot: '4' },
])

const hoverSpot = ref('')
function focus(spot: string) {
  hoverSpot.value = spot
}
function blur() {
  hoverSpot.value = ''
}

const openFaq = ref<number | null>(null)
const deadline = campaignDeadlineShanghai()

type BoardLite = { current: Week | null; history: Week[] }
type PricingLive = {
  slots: Record<AdSlot, AdAvailability>
  board: BoardLite
}
const EMPTY_LIVE: PricingLive = {
  slots: { board: EMPTY_AD_AVAILABILITY, sidebar: EMPTY_AD_AVAILABILITY, app: EMPTY_AD_AVAILABILITY },
  board: { current: null, history: [] },
}

const { data: live } = await useAsyncData<PricingLive>(
  'pricing-live',
  async () => {
    const readSlot = (slot: AdSlot) =>
      requestFetch<AdAvailability>(`/api/ads/availability?slot=${slot}&weeks=1`).catch(() => EMPTY_AD_AVAILABILITY)
    const [board, sidebar, app, boardRes] = await Promise.all([
      readSlot('board'), readSlot('sidebar'), readSlot('app'),
      requestFetch<BoardLite>('/api/board').catch(() => EMPTY_LIVE.board),
    ])
    return {
      slots: { board, sidebar, app },
      board: {
        current: boardRes?.current ?? null,
        history: boardRes?.history ?? [],
      },
    }
  },
  { default: () => EMPTY_LIVE },
)

const liveData = computed(() => live.value ?? EMPTY_LIVE)
const lastWeekTop3 = computed(() => {
  const payload = liveData.value.board
  const week = payload.history[0] ?? payload.current
  if (!week) return []
  // Rows whose listing no longer exists would print a slug as the product name
  // and link to a 404; the archive keeps the old slug, so it is filtered here.
  return sortWeeklyPlacement(
    liveRankingRows(week.ranking, tools).filter((row) => Number(row.votes) > 0),
    (row) => ({
      slug: row.slug,
      paid: Boolean(row.tool.is_paid),
      votes: Number(row.votes) || 0,
      priorRank: row.rank,
    }),
  )
    .slice(0, 3)
    .map((row, index) => ({
      rank: index + 1,
      slug: row.slug,
      name: row.tool.name_en,
      votes: Number(row.votes) || 0,
    }))
})
const top3Label = computed(() =>
  liveData.value.board.history.length
    ? pick("上周前三", "Last week's top 3")
    : pick('本周前三', 'This week’s top 3'),
)

const faqSchema = computed(() =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: pricingFaq.map((item) => ({
      '@type': 'Question',
      name: t(item.q),
      acceptedAnswer: { '@type': 'Answer', text: t(item.a) },
    })),
  }),
)

useSeo({
  title: computed(() =>
    pick('定价：提交与广告位 · dirtool', 'Pricing: submission and ad slots · dirtool'),
  ),
  description: metaDescription,
})

useHead({
  script: [{ type: 'application/ld+json', innerHTML: faqSchema }],
})
</script>

<template>
  <div id="pricing-page" class="src-page pb-page">
    <div class="pb-shell">
      <!-- Left rail: the competitor keeps the pricing page inside the same
           quiet navigation shell as the board. Links use this site's routes. -->
      <aside class="pb-rail pb-rail--left" aria-label="Pricing sections">
        <p class="pb-rail__label">{{ pick('浏览', 'BROWSE') }}</p>
        <nav class="pb-rail__nav">
          <NuxtLink :to="localePath('/')">{{ pick('发布周', 'Launch weeks') }}</NuxtLink>
          <NuxtLink :to="localePath('/weekly')">{{ pick('周榜', 'Weekly board') }}</NuxtLink>
          <NuxtLink :to="localePath('/alternatives')">{{ pick('替代品', 'Alternatives') }}</NuxtLink>
          <NuxtLink class="is-active" :to="localePath('/pricing')">{{ pick('定价', 'Pricing') }}</NuxtLink>
          <NuxtLink :to="localePath('/sponsor')">{{ pick('投放', 'Advertise') }}</NuxtLink>
          <NuxtLink :to="localePath('/seo-check')">{{ pick('SEO 诊断', 'SEO check') }}</NuxtLink>
        </nav>
        <p class="pb-rail__label pb-rail__label--gap">{{ pick('资源', 'RESOURCES') }}</p>
        <nav class="pb-rail__nav">
          <NuxtLink :to="localePath('/submit')">{{ pick('发布产品', 'Submit launch') }}</NuxtLink>
          <NuxtLink :to="localePath('/settings/submissions')">{{ pick('我的发布', 'My launches') }}</NuxtLink>
          <NuxtLink :to="localePath('/rules')">{{ pick('排名规则', 'Ranking rules') }}</NuxtLink>
          <NuxtLink :to="localePath('/faq')">{{ pick('常见问题', 'Questions') }}</NuxtLink>
        </nav>
        <p class="pb-rail__note">
          {{ pick('一次付费，没有订阅。', 'Pay once. Nothing renews.') }}
        </p>
      </aside>

      <main class="pb-main">
        <header class="pb-hero">
          <p class="pb-hero__kicker">{{ pick('定价', 'Pricing') }}</p>
          <h1>{{ title }}</h1>
          <p class="pb-hero__lead">{{ lead }}</p>
          <ul class="pb-hero__promises">
            <li v-for="promise in promises" :key="promise"><span class="pb-check" aria-hidden="true">✓</span>{{ promise }}</li>
          </ul>
          <p class="pb-hero__badge-note">
            {{ pick('展示徽章是可选的。付费收录已经包含 dofollow 链接；不展示徽章也不会失去这条链接。', 'A listing badge is optional. Paid listings already include a dofollow link; you do not need to display the badge to keep it.') }}
          </p>
        </header>

        <section id="plans" class="pb-section" aria-labelledby="pb-plans-title">
          <h2 id="pb-plans-title" class="sr-only">{{ pick('收录方案', 'Listing plans') }}</h2>
          <div class="pb-card-grid pb-card-grid--two">
            <DirectoryPricingPlanCard :plan="freePlan" />
            <DirectoryPricingPlanCard :plan="boostPlan" />
          </div>
          <div v-if="bundleActive() && openAdWeeks(liveData.slots.sidebar).length" class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-stone-950">
            <div>
              <strong>{{ pick('新年首发组合', 'New Year Launch Bundle') }} · {{ centsLabel(LAUNCH_BUNDLE.cents) }}</strong>
              <p class="mt-1">{{ pick('立即上线 + 右栏独占一周，在提交页选择档期。', 'Instant launch + one week in the sidebar. Choose your week when submitting.') }}</p>
              <p class="mt-1 text-xs">{{ pick('北京时间 2027 年 1 月 1 日零点结束', 'Ends Jan 1, 2027 at 00:00 UTC+8') }}</p>
            </div>
            <div class="flex gap-4 font-semibold underline">
              <NuxtLink :to="submitTo('boost')">{{ pick('提交网站', 'Website') }} ↗</NuxtLink>
              <NuxtLink :to="localePath('/apps/submit') + '?plan=boost'">{{ pick('提交应用', 'App') }} ↗</NuxtLink>
            </div>
          </div>
        </section>

        <section id="ads" class="pb-section" aria-labelledby="pb-ads-title">
          <header class="pb-section-head">
            <h2 id="pb-ads-title"><span class="pb-section-head__icon" aria-hidden="true">◈</span>{{ pick('投放', 'Advertise') }}</h2>
            <p>{{ pick('按周预订，周一到周日。把你的品牌放到正在看榜单的开发者和早期用户面前。', 'Booked per week, Monday to Sunday. Put your brand in front of makers and early adopters.') }}</p>
            <NuxtLink :to="localePath('/sponsor')">{{ pick('查看开放周次', 'See availability') }} →</NuxtLink>
          </header>
          <div class="pb-card-grid pb-card-grid--three">
            <DirectoryPricingPlanCard v-for="plan in adPlans" :key="plan.id" :plan="plan" />
          </div>
        </section>

        <section class="pb-section" aria-labelledby="pb-where-title">
          <h2 id="pb-where-title">{{ pick('每个选项显示在哪里', 'Where each option shows') }}</h2>
          <p class="pb-section__intro">{{ pick('编号对应上面的卡片。移到一项，看看它在页面里的位置。', 'The numbers match the cards above. Hover one to see it in the picture.') }}</p>
          <div class="pb-where">
            <ol class="pb-where__list">
              <li
                v-for="item in whereItems"
                :key="item.n"
                :class="{ 'is-focus': hoverSpot === item.spot }"
                @mouseenter="focus(item.spot)"
                @mouseleave="blur"
              >
                <span class="pb-num pb-num--small">{{ item.n }}</span>
                <div>
                  <strong>{{ item.title }}</strong>
                  <p>{{ item.body }}</p>
                </div>
              </li>
            </ol>
            <div class="pb-mock" aria-hidden="true">
              <div class="pb-mock__bar"><span>dirtool</span><span>W47</span></div>
              <div class="pb-mock__body">
                <div class="pb-mock__main">
                  <div class="pb-mock__row" :class="{ 'is-focus': hoverSpot === '1' }"><b>1</b><span>Launch A</span><em>12</em></div>
                  <div class="pb-mock__row is-gold" :class="{ 'is-focus': hoverSpot === '2' }"><b>2</b><span>Launch B · verified</span><em>9</em></div>
                  <div class="pb-mock__row" :class="{ 'is-focus': hoverSpot === 'A' }"><b>A</b><span>Sponsored banner</span><em>↗</em></div>
                  <div class="pb-mock__row"><b>3</b><span>Launch C</span><em>6</em></div>
                </div>
                <div class="pb-mock__rail" :class="{ 'is-focus': hoverSpot === 'B' }">
                  <span>B</span>
                  <p>Your ad here</p>
                  <small>{{ effectiveQuote('sidebar', '1').priceLabel }} / {{ pick('周', 'week') }}</small>
                </div>
              </div>
            </div>
          </div>
          <p class="pb-fine">
            {{ pick('价格为美元，适用时另加 VAT 或销售税。', 'Prices in USD, plus VAT or sales tax where it applies.') }}
          </p>
        </section>

        <section class="pb-section" aria-labelledby="pb-compare-title">
          <h2 id="pb-compare-title">{{ pick('提交包含什么', 'What a submission includes') }}</h2>
          <ul class="pb-card__features">
            <li v-for="feature in boostPlan.features" :key="feature">
              <span class="pb-check" aria-hidden="true">✓</span>{{ feature }}
            </li>
          </ul>
          <p class="pb-fine">
            {{ pick('广告位单独预订，期满自动下线，不改变原收录的外链属性。', 'Ads are booked separately. When the week ends, the ad comes down and your listing’s link settings stay the same.') }}
          </p>
        </section>

        <section class="pb-section" aria-labelledby="pb-faq-title">
          <h2 id="pb-faq-title">{{ pick('常见问题', 'Questions') }}</h2>
          <div class="pb-faq">
            <article v-for="(item, index) in pricingFaq" :key="item.q.en" class="pb-faq__item">
              <h3>
                <button
                  type="button"
                  :aria-expanded="openFaq === index"
                  :aria-controls="openFaq === index ? `pricing-faq-panel-${index}` : undefined"
                  @click="openFaq = openFaq === index ? null : index"
                >
                  <span>{{ t(item.q) }}</span>
                  <span class="pb-faq__chevron" :class="{ 'is-open': openFaq === index }" aria-hidden="true">⌄</span>
                </button>
              </h3>
              <Transition name="content-reveal">
                <p v-if="openFaq === index" :id="`pricing-faq-panel-${index}`">{{ t(item.a) }}</p>
              </Transition>
            </article>
          </div>
        </section>

        <footer class="pb-page-foot">
          <p class="pb-fine">
            {{ pick('页面价格即为实付。免费提交等站长审核。付费提交付款成功后上线。不承诺搜索排名、流量或域名权重。', 'The price on the page is what you pay. A free submission waits for review. A paid submission goes live when payment succeeds. No promise of search rank, traffic, or domain authority.') }}
          </p>
          <p v-if="campaignActive() && campaignDeadlineShanghai()" class="pb-fine">
            {{ pick(`当前优惠截止 ${deadline}（上海时间）。`, `Current pricing ends ${deadline} Asia/Shanghai.`) }}
          </p>
        </footer>
      </main>

      <aside class="pb-rail pb-rail--right" aria-label="Advertising and weekly winners">
        <header class="pb-right-head">
          <strong>{{ pick('投放', 'Advertise') }}</strong>
          <NuxtLink :to="localePath('/sponsor')">{{ pick('所有价格', 'All prices') }}</NuxtLink>
        </header>

        <article v-for="slot in adPlans" :key="slot.id" class="pb-mini-ad">
          <span class="pb-mini-ad__tag">{{ slot.name }}</span>
          <strong>{{ slot.badge }}</strong>
          <p>{{ slot.limited || slot.description }}</p>
          <div class="pb-mini-ad__price">{{ slot.price }} <small>{{ slot.unit }}</small></div>
          <NuxtLink :to="slot.to">{{ pick('查看档期', 'See dates') }} ↗</NuxtLink>
        </article>

        <section v-if="lastWeekTop3.length" class="pb-top3-mini">
          <header>
            <strong>🏆 {{ top3Label }}</strong>
            <NuxtLink :to="localePath('/weekly')">{{ pick('查看全部', 'See all') }} ›</NuxtLink>
          </header>
          <ol>
            <li v-for="row in lastWeekTop3" :key="row.slug">
              <span class="pb-num pb-num--small" :class="`is-rank-${row.rank}`">{{ row.rank }}</span>
              <NuxtLink :to="localePath(`/products/${row.slug}`)"><strong>{{ row.name }}</strong><em>{{ row.votes }} {{ pick('票', 'votes') }}</em></NuxtLink>
            </li>
          </ol>
        </section>

        <p class="pb-right-foot">
          © 2026 dirtool ·
          <NuxtLink :to="localePath('/weekly')">{{ pick('周榜', 'Weekly') }}</NuxtLink> ·
          <NuxtLink :to="localePath('/pricing')">{{ pick('定价', 'Pricing') }}</NuxtLink> ·
          <NuxtLink :to="localePath('/submit')">{{ pick('提交', 'Submit') }}</NuxtLink>
        </p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.pb-page { --pb-line: #e5e7eb; --pb-ink: #17181a; --pb-muted: #6b7280; --pb-gold: #f5c451; --pb-gold-soft: #fff9e8; --pb-green: #6fbf3b; }
.pb-shell { display: grid; grid-template-columns: 216px minmax(0, 1fr) 286px; max-width: 1440px; margin: 0 auto; min-height: 70vh; }
.pb-rail { min-width: 0; padding: 30px 18px 40px; }
.pb-rail--left { border-right: 1px dashed var(--pb-line); }
.pb-rail--right { border-left: 1px dashed var(--pb-line); }
.pb-rail__label { margin: 0 0 10px; font-size: 10px; font-weight: 800; letter-spacing: .14em; color: var(--pb-muted); text-transform: uppercase; }
.pb-rail__label--gap { margin-top: 26px; }
.pb-rail__nav { display: grid; gap: 2px; }
.pb-rail__nav a { display: block; padding: 8px 10px; border-radius: 8px; font-size: 13px; color: #3f4145; text-decoration: none; }
.pb-rail__nav a:hover { background: #f3f4f6; }
.pb-rail__nav a.is-active { background: #fff4d6; color: #7a4b00; font-weight: 700; }
.pb-rail__note { margin: 28px 10px 0; padding-top: 16px; border-top: 1px solid var(--pb-line); font-size: 12px; line-height: 1.6; color: var(--pb-muted); }
.pb-main { min-width: 0; padding: 30px 32px 56px; }
.pb-hero { text-align: center; margin: 0 0 30px; }
.pb-hero__kicker { margin: 0; font-size: 11px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: #9a6700; }
.pb-hero h1 { margin: 8px 0 8px; font-size: clamp(30px, 4vw, 42px); line-height: 1.1; letter-spacing: -.035em; font-weight: 800; color: var(--pb-ink); }
.pb-hero__lead { margin: 0; font-size: 14px; color: var(--pb-muted); }
.pb-hero__promises { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 18px; margin: 14px 0 0; padding: 0; list-style: none; }
.pb-hero__promises li { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--pb-muted); }
.pb-hero__badge-note { margin: 10px auto 0; max-width: 620px; font-size: 11px; line-height: 1.5; color: var(--pb-muted); }
.pb-check { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; border-radius: 999px; background: #e8f6dc; color: #4f992d; font-size: 11px; font-weight: 900; line-height: 1; }
.pb-section { margin-top: 34px; }
.pb-section h2 { margin: 0 0 10px; font-size: 23px; letter-spacing: -.025em; color: var(--pb-ink); }
.pb-section__intro { margin: 0 0 18px; font-size: 13px; color: var(--pb-muted); }
.pb-card-grid { display: grid; gap: 14px; }
.pb-card-grid--two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pb-card-grid--three { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 14px; }
.pb-card { display: flex; flex-direction: column; min-width: 0; padding: 20px; border: 1px solid var(--pb-line); border-radius: 16px; background: #fff; box-shadow: 0 1px 2px rgba(20,20,20,.03); }
.pb-card.is-featured { background: var(--pb-gold-soft); border-color: #f0d58b; box-shadow: 0 6px 22px rgba(245,196,81,.12); }
.pb-card.is-compact { padding: 16px; }
.pb-card__head { display: flex; align-items: center; gap: 10px; }
.pb-num { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 22px; height: 22px; border-radius: 999px; background: #17181a; color: #fff; font-size: 11px; font-weight: 800; }
.pb-num--small { width: 20px; height: 20px; font-size: 10px; }
.pb-num.is-rank-1 { background: #f5b426; color: #4a3400; }
.pb-num.is-rank-2 { background: #c9ced6; color: #2a2d33; }
.pb-num.is-rank-3 { background: #e0b48a; color: #3a2a1a; }
.pb-card__title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.pb-card__title strong { font-size: 15px; color: var(--pb-ink); }
.pb-pill { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; background: #dff3c4; color: #2d6416; font-size: 10px; font-weight: 800; }
.pb-card.is-featured .pb-pill { background: var(--pb-gold); color: #3d2b00; }
.pb-card__mark { margin-left: auto; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border: 1px solid var(--pb-line); border-radius: 8px; color: #9a6700; font-size: 13px; }
.pb-card__desc { margin: 12px 0 10px; font-size: 12px; color: var(--pb-muted); }
.pb-card__price { display: flex; align-items: baseline; gap: 6px; padding-bottom: 12px; border-bottom: 1px solid var(--pb-line); }
.pb-card__price small { font-size: 11px; color: var(--pb-muted); }
.pb-card__price s { font-size: 13px; color: var(--pb-muted); }
.pb-card__price strong { font-size: 34px; line-height: 1; letter-spacing: -.04em; color: var(--pb-ink); }
.pb-card.is-compact .pb-card__price strong { font-size: 28px; }
.pb-card__price span { font-size: 11px; color: var(--pb-muted); }
.pb-card__limited { margin: 7px 0 0; font-size: 11px; font-weight: 700; color: #4f992d; }
.pb-card__features { display: grid; gap: 7px; margin: 12px 0 18px; padding: 0; list-style: none; }
.pb-card__features li { display: flex; align-items: flex-start; gap: 8px; font-size: 12px; line-height: 1.45; color: #3e4146; }
.pb-card__cta { display: inline-flex; align-items: center; justify-content: center; margin-top: auto; min-height: 36px; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 999px; background: #fff; color: var(--pb-ink); font-size: 12px; font-weight: 700; text-decoration: none; }
.pb-card__cta:hover { border-color: #17181a; }
.pb-card__cta.is-solid { background: #17181a; border-color: #17181a; color: #fff; }
.pb-section-head { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; align-items: start; margin-bottom: 14px; }
.pb-section-head h2 { display: flex; align-items: center; gap: 8px; margin: 0; }
.pb-section-head__icon { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 6px; background: #f3f4f6; font-size: 12px; }
.pb-section-head p { grid-column: 1; margin: 0; font-size: 12px; color: var(--pb-muted); }
.pb-section-head > a { grid-column: 2; grid-row: 1 / span 2; align-self: center; font-size: 12px; font-weight: 700; color: #8a5a00; text-decoration: none; }
.pb-where { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); gap: 20px; align-items: start; }
.pb-where__list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.pb-where__list li { display: flex; gap: 10px; padding: 10px; border-radius: 10px; }
.pb-where__list li.is-focus { background: #fff7e6; }
.pb-where__list strong { font-size: 13px; }
.pb-where__list p { margin: 3px 0 0; font-size: 12px; line-height: 1.5; color: var(--pb-muted); }
.pb-mock { min-width: 0; overflow: hidden; padding: 10px; border: 1px solid var(--pb-line); border-radius: 14px; background: #fff; box-shadow: 0 8px 22px rgba(20,20,20,.06); }
.pb-mock__bar { display: flex; justify-content: space-between; padding: 6px 8px; border-radius: 8px; background: #17181a; color: #fff; font-size: 10px; }
.pb-mock__body { display: grid; grid-template-columns: minmax(0, 1fr) 86px; gap: 8px; margin-top: 8px; }
.pb-mock__main { display: grid; gap: 4px; min-width: 0; }
.pb-mock__row { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 6px; align-items: center; padding: 6px; border: 1px solid var(--pb-line); border-radius: 7px; font-size: 10px; }
.pb-mock__row b { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; background: #17181a; color: #fff; font-size: 8px; }
.pb-mock__row em { color: var(--pb-muted); font-style: normal; }
.pb-mock__row.is-gold { background: #fff8e2; border-color: #f0d58b; }
.pb-mock__row.is-focus { outline: 2px solid #f5c451; }
.pb-mock__rail { padding: 8px; border: 1px dashed #d1d5db; border-radius: 8px; font-size: 9px; color: var(--pb-muted); }
.pb-mock__rail.is-focus { outline: 2px solid #f5c451; background: #fff8e2; }
.pb-mock__rail p { margin: 6px 0 2px; }
.pb-mock__rail small { font-size: 9px; }
.pb-fine { margin: 12px 0 0; font-size: 11px; line-height: 1.6; color: var(--pb-muted); }
.pb-table-wrap { overflow-x: auto; border: 1px solid var(--pb-line); border-radius: 14px; background: #fff; }
.pb-table { width: 100%; min-width: 520px; border-collapse: collapse; font-size: 12px; }
.pb-table th, .pb-table td { padding: 10px 12px; border-bottom: 1px solid var(--pb-line); text-align: left; vertical-align: middle; }
.pb-table tbody tr:last-child th, .pb-table tbody tr:last-child td { border-bottom: 0; }
.pb-table thead th { font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: var(--pb-muted); }
.pb-table tbody th { font-weight: 600; color: #3e4146; }
.pb-table .is-boost { background: #fffaf0; }
.pb-faq { border: 1px solid var(--pb-line); border-radius: 14px; background: #fff; overflow: hidden; }
.pb-faq__item { border-bottom: 1px solid var(--pb-line); }
.pb-faq__item:last-child { border-bottom: 0; }
.pb-faq__item h3 { margin: 0; }
.pb-faq__item button { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 14px; padding: 14px 16px; border: 0; background: none; color: var(--pb-ink); font-size: 13px; font-weight: 600; text-align: left; cursor: pointer; }
.pb-faq__chevron { flex: none; width: 16px; color: #6b7280; font-size: 18px; line-height: 1; transition: transform .15s; }
.pb-faq__chevron.is-open { transform: rotate(180deg); }
.pb-faq__item p { margin: 0; padding: 0 16px 14px; font-size: 12px; line-height: 1.65; color: var(--pb-muted); }
.pb-page-foot { margin-top: 30px; padding-top: 16px; border-top: 1px solid var(--pb-line); }
.pb-right-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 12px; font-size: 12px; }
.pb-right-head a { color: var(--pb-muted); font-size: 11px; text-decoration: none; }
.pb-mini-ad { margin-bottom: 12px; padding: 14px; border: 1px dashed #d1d5db; border-radius: 14px; background: #fff; }
.pb-mini-ad__tag { display: inline-block; margin-bottom: 8px; padding: 2px 7px; border-radius: 999px; background: #f3f4f6; color: #4b5563; font-size: 10px; font-weight: 700; }
.pb-mini-ad strong { display: block; font-size: 13px; }
.pb-mini-ad p { margin: 5px 0 9px; font-size: 11px; line-height: 1.5; color: var(--pb-muted); }
.pb-mini-ad__price { font-size: 15px; font-weight: 800; }
.pb-mini-ad__price small { font-size: 10px; font-weight: 500; color: var(--pb-muted); }
.pb-mini-ad > a { display: inline-flex; margin-top: 10px; padding: 6px 10px; border-radius: 999px; background: #e9f7d9; color: #2d6416; font-size: 11px; font-weight: 800; text-decoration: none; }
.pb-top3-mini { margin-top: 18px; padding: 14px; border: 1px solid var(--pb-line); border-radius: 14px; background: #fff; }
.pb-top3-mini header { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; }
.pb-top3-mini header a { color: var(--pb-muted); font-size: 11px; text-decoration: none; }
.pb-top3-mini ol { display: grid; gap: 8px; margin: 12px 0 0; padding: 0; list-style: none; }
.pb-top3-mini li { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pb-top3-mini li a { display: flex; flex: 1; justify-content: space-between; gap: 8px; min-width: 0; color: inherit; text-decoration: none; }
.pb-top3-mini li strong { flex: 1; min-width: 0; overflow: hidden; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.pb-top3-mini li em { flex: none; color: var(--pb-muted); font-size: 10px; font-style: normal; }
.pb-right-foot { margin: 18px 0 0; font-size: 10px; line-height: 1.7; color: #9ca3af; }
.pb-right-foot a { color: inherit; text-decoration: none; }
@media (max-width: 1180px) {
  .pb-shell { grid-template-columns: minmax(0, 1fr) 272px; }
  .pb-rail--left { display: none; }
  .pb-main { padding: 28px 24px 48px; }
}
@media (max-width: 900px) {
  .pb-shell { display: block; }
  .pb-rail--right { display: none; }
  .pb-main { padding: 24px 18px 40px; }
}
@media (max-width: 720px) {
  .pb-card-grid--two, .pb-card-grid--three, .pb-where { grid-template-columns: 1fr; }
  .pb-hero h1 { font-size: 30px; }
}
</style>
