<script setup lang="ts">
import { EMPTY_AD_AVAILABILITY, openAdWeeks, type AdAvailability } from '~/composables/useAds'
import { campaignActive } from '~~/shared/content/campaign'
import { campaignDeadlineShanghai, centsLabel } from '~~/shared/content/billboard'
import { adPriceCents, bundleActive, LAUNCH_BUNDLE } from '~~/shared/content/pricing'
import { effectiveQuote } from '~~/shared/utils/pricing-effective'
import { sortWeeklyPlacement } from '~~/shared/utils/board-listing'
import { liveRankingRows } from '~~/shared/utils/archive-rows'
import { listingFaq, listingOffer } from '~~/shared/utils/listing-offers'
import { faqPageSchema } from '~~/shared/utils/schema'
import { tools } from '~~/shared/utils/catalog'
import type { Week } from '~~/shared/types/catalog'

const { lang, pick } = useLang()
const localePath = usePublicPath()
const requestFetch = useRequestFetch()
const { data: pendingFree } = await useFreeReviewCount()
const pricingFaq = computed(() => listingFaq(lang.value === 'zh'))
const title = computed(() => pick('选择产品收录方案', 'Choose Your Listing Plan'))
const lead = computed(() => pick(
  '免费提交等待审核，或选择极速收录立即上线。网站和应用同价，无需订阅。',
  'Submit free for manual review or publish instantly with Fast-Track. One-time pricing for websites and apps.',
))
const metaDescription = computed(() => pick(
  `比较免费标准收录和 ${boostPlan.value.price} 极速收录。一次付款，即刻上线，获得独立产品页与永久 dofollow 外链。广告位按周单独预订。`,
  `Compare free review with a ${boostPlan.value.price} one-time Fast-Track listing. Publish instantly with a permanent dofollow backlink. Weekly ads start at ${effectiveQuote('sidebar', '1').priceLabel}.`,
))
const promises = computed(() => [
  pick('无订阅', 'No subscription'),
  pick('安全结账', 'Secure checkout'),
  pick('付款确认后即刻上线', 'Instant publishing with Fast-Track'),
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

const freePlan = computed<PlanView>(() => ({
  ...listingOffer('free', lang.value === 'zh'),
  n: '1',
  limited: pendingFree.value ? pick(`${pendingFree.value} 个免费提交正在等待审核`, `${pendingFree.value} free submissions awaiting review`) : undefined,
  to: submitTo('free'),
}))
const boostPlan = computed<PlanView>(() => ({
  ...listingOffer('boost', lang.value === 'zh'),
  n: '2',
  to: submitTo('boost'),
}))
const dimensions = computed(() => pick(
  ['上线时间', '外链', '详情页', '展示位置', '内容更新'],
  ['Publishing', 'Backlink', 'Product page', 'Visibility', 'Updates'],
))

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
  { n: '1', title: pick('收录', 'Directory listing'), body: pick(`免费收录需审核，提供 nofollow 链接。${boostPlan.value.price} 极速收录即刻上线，提供永久 dofollow 外链。`, `Free listings include a nofollow link after review. Fast-Track includes instant publishing and a permanent dofollow backlink for ${boostPlan.value.price}.`), spot: '1' },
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

const faqSchema = computed(() => JSON.stringify(faqPageSchema(
  pricingFaq.value.map(({ q, a }) => ({ question: q, answer: a })),
)))

useSeo({
  title: computed(() =>
    pick('定价：提交与广告位 · DirTool', 'Directory Pricing | Free vs. Fast-Track Listings · DirTool'),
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
          <NuxtLink :to="localePath('/faq')">{{ pick('常见问题', 'Frequently Asked Questions') }}</NuxtLink>
        </nav>
        <p class="pb-rail__note">
          {{ pick('一次付费，没有订阅。', 'Pay once. Nothing renews.') }}
        </p>
      </aside>

      <div class="pb-main">
        <header class="pb-hero">
          <p class="pb-hero__kicker">{{ pick('定价', 'Pricing') }}</p>
          <h1>{{ title }}</h1>
          <p class="pb-hero__lead">{{ lead }}</p>
          <ul class="pb-hero__promises">
            <li v-for="promise in promises" :key="promise"><span class="pb-check" aria-hidden="true">✓</span>{{ promise }}</li>
          </ul>
          <p class="pb-hero__badge-note">
            {{ pick('极速收录无需互链或在官网展示徽章。', 'Fast-Track includes a permanent dofollow backlink. No reciprocal link or badge required.') }}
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
              <div class="pb-mock__bar"><span>DirTool</span><span>{{ pick('展示位置示意', 'Placement preview') }}</span></div>
              <div class="pb-mock__body">
                <div class="pb-mock__main">
                  <div class="pb-mock__row is-gold" :class="{ 'is-focus': hoverSpot === '4' }">
                    <b>4</b><span>{{ pick('首屏应用展示', 'App showcase') }}</span><em>↗</em>
                  </div>
                  <div class="pb-mock__row" :class="{ 'is-focus': hoverSpot === '1' }">
                    <b>1</b><span>{{ pick('产品收录', 'Directory listing') }}</span><em>↗</em>
                  </div>
                  <div class="pb-mock__row"><b>★</b><span>{{ pick('周榜前三名', 'Weekly top 3') }}</span></div>
                  <div class="pb-mock__row" :class="{ 'is-focus': hoverSpot === '2' }">
                    <b>2</b><span>{{ pick('赞助横幅', 'Sponsored banner') }}</span><em>↗</em>
                  </div>
                </div>
                <div class="pb-mock__rail" :class="{ 'is-focus': hoverSpot === '3' }">
                  <span>3</span>
                  <p>{{ pick('右栏广告', 'Sidebar ad') }}</p>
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
          <h2 id="pb-compare-title">{{ pick('收录权益对比', 'Compare Listing Benefits') }}</h2>
          <div class="pb-table-wrap">
            <table class="pb-table" aria-labelledby="pb-compare-title">
              <thead>
                <tr>
                  <th scope="col">{{ pick('权益', 'Feature') }}</th>
                  <th scope="col">{{ freePlan.name }}</th>
                  <th scope="col" class="is-boost">{{ boostPlan.name }}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{{ pick('计费', 'Billing') }}</th>
                  <td>{{ freePlan.price }} · {{ freePlan.unit }}</td>
                  <td class="is-boost">{{ boostPlan.price }} · {{ boostPlan.unit }}</td>
                </tr>
                <tr v-for="(name, index) in dimensions" :key="name">
                  <th scope="row">{{ name }}</th>
                  <td>{{ freePlan.features[index] }}</td>
                  <td class="is-boost">{{ boostPlan.features[index] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="pb-fine">
            {{ pick('广告位单独预订，期满自动下线，不改变原收录的外链属性。', 'Weekly ads are optional. Your listing and backlink remain active when the ad placement ends.') }}
          </p>
        </section>

        <section class="pb-section" aria-labelledby="pb-faq-title">
          <h2 id="pb-faq-title">{{ pick('常见问题', 'Frequently Asked Questions') }}</h2>
          <div class="pb-faq">
            <article v-for="(item, index) in pricingFaq" :key="item.q" class="pb-faq__item">
              <h3>
                <button
                  type="button"
                  :aria-expanded="openFaq === index"
                  :aria-controls="openFaq === index ? `pricing-faq-panel-${index}` : undefined"
                  @click="openFaq = openFaq === index ? null : index"
                >
                  <span>{{ item.q }}</span>
                  <span class="pb-faq__chevron" :class="{ 'is-open': openFaq === index }" aria-hidden="true">⌄</span>
                </button>
              </h3>
              <Transition name="content-reveal">
                <p v-show="openFaq === index" :id="`pricing-faq-panel-${index}`">{{ item.a }}</p>
              </Transition>
            </article>
          </div>
        </section>

        <footer class="pb-page-foot">
          <p class="pb-fine">
            {{ pick('所有价格均以美元计价。搜索排名、流量和域名权重由第三方决定。', 'All prices are in USD. Search rankings, traffic and domain authority are not guaranteed.') }}
          </p>
          <p v-if="campaignActive() && campaignDeadlineShanghai()" class="pb-fine">
            {{ pick(`当前优惠截止 ${deadline}（上海时间）。`, `Current pricing ends ${deadline} Asia/Shanghai.`) }}
          </p>
        </footer>
      </div>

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
          © 2026 DirTool ·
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
#pricing-page .pb-hero h1 { margin: 8px 0 8px; font-size: clamp(30px, 4vw, 42px); line-height: 1.1; letter-spacing: -.035em; font-weight: 800; color: var(--pb-ink); }
.pb-hero__lead { margin: 0; font-size: 14px; color: var(--pb-muted); }
#pricing-page .pb-hero__promises { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 18px; margin: 14px 0 0; padding: 0; list-style: none; }
.pb-hero__promises li { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--pb-muted); }
#pricing-page .pb-hero__badge-note { margin: 10px auto 0; max-width: 620px; font-size: 11px; line-height: 1.5; color: var(--pb-muted); }
.pb-check { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; border-radius: 999px; background: #e8f6dc; color: #4f992d; font-size: 11px; font-weight: 900; line-height: 1; }
.pb-section { margin-top: 34px; }
#pricing-page .pb-section h2 { margin: 0 0 10px; font-size: 23px; letter-spacing: -.025em; color: var(--pb-ink); }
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
.pb-table { width: 100%; table-layout: fixed; overflow-wrap: anywhere; border-collapse: collapse; font-size: 12px; }
.pb-table th, .pb-table td { padding: 10px 12px; border-bottom: 1px solid var(--pb-line); text-align: left; vertical-align: middle; }
.pb-table tbody tr:last-child th, .pb-table tbody tr:last-child td { border-bottom: 0; }
.pb-table thead th { font-size: 13px; font-weight: 700; }
.pb-table thead th:first-child { width: 24%; }
@media (max-width: 520px) {
  .pb-table td, .pb-table th, .pb-table thead th { padding: 10px 5px; font-size: 12px; }
  .pb-table, .pb-table tbody, .pb-table thead { display: block; }
  .pb-table tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pb-table thead th:first-child { display: none; }
  .pb-table tbody th { grid-column: 1/-1; background: #f7f6f4; padding: 6px 10px; font-size: 11px; }
  .pb-table td, .pb-table thead th { padding: 10px; }
}
.pb-table tbody th { font-weight: 600; color: #3e4146; }
.pb-table .is-boost { background: #fffaf0; }
.pb-faq { border: 1px solid var(--pb-line); border-radius: 14px; background: #fff; overflow: hidden; }
.pb-faq__item { border-bottom: 1px solid var(--pb-line); }
.pb-faq__item:last-child { border-bottom: 0; }
.pb-faq__item h3 { margin: 0; }
#pricing-page .pb-faq__item button { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 14px; padding: 14px 16px; border: 0; background: none; color: var(--pb-ink); font-size: 13px; font-weight: 600; text-align: left; cursor: pointer; }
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
