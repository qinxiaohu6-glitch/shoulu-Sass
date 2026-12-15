import { billboardStandardCents } from './billboard.ts'

/**
 * Canonical pricing table for standard purchases:
 * one-time Fast-Track publishing and weekly advertising.
 * Standard, Featured and Pro stay in the table so an old unpaid row can
 * still be labelled. They are not offered. Checkout reads the server
 * functions below, never a request-body amount.
 *
 * Every user-visible string is a `{ en, zh }` pair. When you change a price
 * here, change it in `comparison` too — the table is rendered from the same
 * tier order, and a stale row is the easiest way to mislead a buyer.
 */

export type Pair = { en: string; zh: string }
export type PairList = { en: string[]; zh: string[] }

export interface PriceTier {
  id: string
  name: Pair
  tagline: Pair
  /** Regular list price, before any campaign discount. */
  price: string
  /** Regular list price in minor units. */
  amountCents: number
  /**
   * Campaign price in minor units. Charged only while the campaign clock is
   * open; after it ends the regular `amountCents` is charged again.
   */
  saleCents?: number
  unit: Pair
  features: PairList
  cta: Pair
  badge?: Pair
  /**
   * False: an old purchase can still be priced and fulfilled. The pricing
   * page and the submit form do not offer it.
   */
  forSale?: boolean
}

export const tiers: PriceTier[] = [
  {
    id: 'free',
    name: { en: 'Free Standard Listing', zh: '免费标准收录' },
    tagline: { en: 'Join the review queue at no cost.', zh: '免费加入人工审核队列。' },
    price: '$0',
    amountCents: 0,
    unit: { en: 'Free forever', zh: '永久免费' },
    features: {
      en: [
        'Manual review, subject to approval',
        'Standard nofollow link',
        'Product page with a description and category',
        'Standard directory placement',
        'Resubmit for review after rejection',
      ],
      zh: [
        '人工排队审核，通过后上线',
        '标准 nofollow 外链',
        '独立详情页，展示产品介绍与分类',
        '常规目录展示',
        '未通过可修改后重新提交审核',
      ],
    },
    cta: { en: 'Submit for Free', zh: '免费提交' },
  },
  {
    id: 'boost',
    name: { en: 'Fast-Track Dofollow Listing', zh: '极速 Dofollow 收录' },
    badge: { en: 'Recommended', zh: '推荐' },
    tagline: { en: 'Launch immediately with a lasting link to your product.', zh: '发布当日即刻上线，永久保留外链。' },
    price: '$6.99',
    amountCents: 699,
    unit: { en: 'One-time payment', zh: '一次性付款' },
    features: {
      en: [
        'Instant publishing after payment confirmation',
        'Permanent dofollow backlink',
        'SEO-optimized product page with structured data',
        'Paid badge and priority in recommended category listings and on the weekly board',
        'Request description and link updates through support',
      ],
      zh: [
        '付款确认后立即上线，无需排队',
        '永久 dofollow 外链',
        '含结构化数据的 SEO 优化详情页',
        '付费标识，产品分类默认推荐与周榜优先展示',
        '可随时联系客服申请修改描述和链接',
      ],
    },
    cta: { en: 'Get Instant Dofollow Listing →', zh: '立即获得 Dofollow 收录 →' },
  },
  {
    id: 'standard',
    forSale: false,
    name: { en: 'Standard', zh: '标准' },
    tagline: {
      en: 'Goes live when payment succeeds. Permanent dofollow backlink.',
      zh: '付款成功后上线。永久 dofollow 反链。',
    },
    price: '$19',
    amountCents: 1900,
    saleCents: 900,
    unit: { en: 'one-time', zh: '一次性' },
    features: {
      en: ['When payment succeeds', 'Permanent dofollow', 'Listed above free', 'Weekly board eligible'],
      zh: ['付款成功后上线', '永久 dofollow', '已停售', '可参与每周榜'],
    },
    cta: { en: 'Standard', zh: '标准' },
  },
  {
    id: 'featured',
    forSale: false,
    name: { en: 'Featured', zh: '精选' },
    tagline: {
      en: 'Dofollow backlink, a 7-day category pin, and a homepage card.',
      zh: 'dofollow 反链、分类置顶 7 天，以及首页卡片。',
    },
    price: '$39',
    amountCents: 3900,
    saleCents: 1900,
    unit: { en: 'one-time', zh: '一次性' },
    features: {
      en: [
        'Everything in Standard',
        'Directory + category pin, 7 days',
        'Homepage card slot',
        'Product Spotlight article',
        'Then returns to Standard order',
      ],
      zh: ['包含标准档全部权益', '目录与分类置顶 7 天', '首页卡片位', 'Spotlight 深度文章', '之后回到标准档排序'],
    },
    cta: { en: 'Featured', zh: '精选' },
    // Boost already carries "Most popular" / 最多人选. A second card with the
    // same Chinese badge made the two paid tiers look interchangeable, so this
    // one names what actually differs: the pin plus the homepage card.
    badge: { en: 'Widest reach', zh: '曝光最广' },
  },
  {
    id: 'pro',
    forSale: false,
    name: { en: 'Pro', zh: '专业' },
    tagline: {
      en: 'Same as Featured, with a 90-day category pin and four copy edits a year.',
      zh: '包含精选档，分类置顶 90 天，全年 4 次文案修改。',
    },
    price: '$69',
    amountCents: 6900,
    saleCents: 2900,
    unit: { en: 'one-time', zh: '一次性' },
    features: {
      en: [
        'Everything in Featured, including the Spotlight',
        'Category pin, 90 days',
        '4 copy edits / year',
        'Questions go to the contact address in the footer.',
      ],
      zh: ['包含精选档全部权益（含 Spotlight 深度文章）', '分类置顶 90 天', '全年 4 次文案修改', '问题发到页脚的联系地址。'],
    },
    cta: { en: 'Pro', zh: '专业' },
  },
]

export interface AdPlan {
  id: 'board' | 'sidebar' | 'app'
  name: Pair
  price: string
  unit: Pair
  where: Pair
  pitch: Pair
  bullets: PairList
  bundle: Pair
  /**
   * The same numbers as `price` / `bundle`, in minor units. Checkout reads
   * these on the server; the strings above are for rendering only. Keeping
   * both on the same object is what stops a copy edit from quietly changing
   * the price without changing the charge.
   */
  weeklyCents: number
  /** Campaign price per week. Regular `weeklyCents` returns after the clock. */
  saleWeeklyCents?: number
  bundleWeeks: number
  /** Regular four-week price. */
  bundleCents: number
  /** Campaign four-week price. Regular `bundleCents` returns after the clock. */
  saleBundleCents?: number
}

/** The only two purchase lengths the pricing page advertises. */
export const AD_WEEK_OPTIONS = [1, 4] as const

export const adPlans: AdPlan[] = [
  {
    id: 'board',
    name: { en: 'Launch board ad', zh: '发布榜广告' },
    price: '$19.99',
    weeklyCents: 1999,
    bundleWeeks: 4,
    bundleCents: 7996,
    unit: { en: '/ week', zh: '/ 周' },
    where: {
      en: 'One sponsored banner on the launch board, under the top 3',
      zh: '发布榜前三名下面的一条赞助横幅',
    },
    pitch: {
      en: 'One brand per week. The banner runs Monday to Sunday.',
      zh: '每周一个品牌。横幅从周一展示到周日。',
    },
    bullets: {
      en: [
        'Sponsored banner under the top 3',
        'Shown on the launch board and the homepage',
        'One brand per week',
        'Your logo, name, headline and button',
        'Monday to Sunday',
      ],
      zh: [
        '前三名下面的赞助横幅',
        '同时出现在发布榜和首页',
        '每周只卖给一个品牌',
        '包含 logo、名称、一句话和按钮',
        '周一到周日',
      ],
    },
    bundle: { en: 'Four weeks is four times the weekly price', zh: '连订 4 周按周价乘 4' },
  },
  {
    id: 'sidebar',
    name: { en: 'Right sidebar ad', zh: '右栏广告' },
    price: '$9.99',
    weeklyCents: 999,
    bundleWeeks: 4,
    bundleCents: 3996,
    unit: { en: '/ week', zh: '/ 周' },
    where: {
      en: 'The rail on the homepage and the just-added feed',
      zh: '首页与「最新收录」页的右栏',
    },
    pitch: {
      en: 'The rail does not scroll away — it stays in view for the whole visit on both pages.',
      zh: '右栏不随页面滚走 —— 访客在这两页停留的整段时间里一直看到它。',
    },
    bullets: {
      en: [
        'Top of the rail on the homepage and the just-added feed',
        'A card with your logo and one line',
        'Seven days, starting Monday',
      ],
      zh: ['首页 + 最新收录页的右栏顶部', '卡片形态，含 logo 与一句话', '展示 7 天，周一起算'],
    },
    bundle: { en: 'Four weeks is four times the weekly price', zh: '连订 4 周按周价乘 4' },
  },
  {
    /**
     * One booking, three homepage positions: the hero's left rail plus the two
     * rails flanking the directory feed. It is a single SKU on purpose — three
     * separate slots would mean three checkouts and three weekly conflicts for
     * what a buyer experiences as one campaign.
     */
    id: 'app',
    name: { en: 'App showcase', zh: 'APP 广告位' },
    price: '$19.99',
    weeklyCents: 1999,
    bundleWeeks: 4,
    bundleCents: 7996,
    unit: { en: '/ week', zh: '/ 周' },
    where: {
      en: 'Three spots on the homepage: the hero rail and both directory rails',
      zh: '首页三处：首屏左栏，以及榜单左右两栏',
    },
    pitch: {
      en: 'Built for app developers: one booking puts your app beside the hero and in both rails for the whole week.',
      zh: '为应用开发者准备的位子：订一次，你的应用整周同时出现在首屏左栏与左右两栏。',
    },
    bullets: {
      en: [
        'Hero left rail, plus the left and right rails of the directory',
        'A card with your icon, name and one line',
        'Seven days, starting Monday',
        'One app per week',
      ],
      zh: ['首屏左栏 + 榜单左右两栏，共三处', '卡片形态，含图标、名称与一句话', '展示 7 天，周一起算', '每周只卖给一个应用'],
    },
    bundle: { en: 'Four weeks is four times the weekly price', zh: '连订 4 周按周价乘 4' },
  },
]

/**
 * Rows are aligned to `tiers` order: free, boost, standard, featured, pro.
 * The price row is rendered from `effectiveQuote` on /pricing so the table
 * shows the amount charged, not a second list of numbers.
 */
export const comparison: { label: Pair; values: Pair[] }[] = [
  {
    label: { en: 'Go live', zh: '上线' },
    values: [
      { en: 'After manual approval', zh: '人工审核通过后上线' },
      { en: 'When payment succeeds', zh: '付款成功后上线' },
      { en: 'When payment succeeds', zh: '付款成功后上线' },
      { en: 'When payment succeeds', zh: '付款成功后上线' },
      { en: 'When payment succeeds', zh: '付款成功后上线' },
    ],
  },
  {
    label: { en: 'Link', zh: '链接' },
    values: [
      { en: 'Nofollow', zh: 'nofollow' },
      { en: 'Permanent dofollow', zh: '永久 dofollow' },
      { en: 'Permanent dofollow', zh: '永久 dofollow' },
      { en: 'Permanent dofollow', zh: '永久 dofollow' },
      { en: 'Permanent dofollow', zh: '永久 dofollow' },
    ],
  },
  {
    label: { en: 'Verified badge', zh: '认证徽章' },
    values: [
      { en: '—', zh: '—' },
      { en: 'Gold badge', zh: '金色徽章' },
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
    ],
  },
  {
    label: { en: 'Pin', zh: '置顶' },
    values: [
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: '7 days', zh: '7 天' },
      { en: '90 days', zh: '90 天' },
    ],
  },
  {
    label: { en: 'Spotlight article', zh: 'Spotlight 深度文章' },
    values: [
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: 'Included', zh: '包含' },
      { en: 'Included', zh: '包含' },
    ],
  },
  {
    label: { en: 'Homepage', zh: '首页' },
    values: [
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: '—', zh: '—' },
      { en: 'Card slot', zh: '卡片位' },
      { en: 'Card slot', zh: '卡片位' },
    ],
  },
]

export const pricingFaq: { q: Pair; a: Pair }[] = [
  {
    q: { en: 'Is this a recurring subscription?', zh: '需要订阅或续费吗？' },
    a: {
      en: 'No. Pay {price} once for Fast-Track. Your product page and permanent dofollow backlink have no renewal fees. All listings must continue to meet our publishing guidelines.',
      zh: '无需订阅。极速收录仅需一次性支付 {price}，产品页和永久 dofollow 外链无需续费。所有产品均需持续符合收录规范。',
    },
  },
  {
    q: { en: 'How fast will my software or AI tool go live?', zh: '提交后多久上线？' },
    a: {
      en: 'Fast-Track listings go live as soon as payment is confirmed. Free submissions enter manual review in the order received. Review time depends on the queue, and approval is not guaranteed.',
      zh: '极速收录在确认付款后立即上线。免费提交按提交顺序进入人工审核，时间取决于队列长度，不保证通过。',
    },
  },
  {
    q: { en: 'What types of products can I submit to DirTool?', zh: 'DirTool 支持哪些产品？' },
    a: {
      en: 'Submit AI tools, SaaS products, developer utilities, browser extensions and productivity software with a working public website. For iOS, Android and macOS apps, use your App Store or Google Play link.',
      zh: '支持有可访问官网的 AI 工具、SaaS 产品、开发者工具、浏览器扩展和效率软件。iOS、Android 与 macOS 应用可通过 App Store 或 Google Play 链接提交。',
    },
  },
  {
    q: { en: 'Will Google and AI search engines index my product page?', zh: 'Google 和 AI 搜索引擎会收录产品页吗？' },
    a: {
      en: 'DirTool publishes a dedicated URL with semantic HTML and structured data and lists public pages in XML sitemaps. These help Google, Bing and AI search services discover your product. Each service decides what to crawl, index, rank or cite.',
      zh: 'DirTool 为产品提供独立网址、语义化 HTML 和结构化数据，并将公开页面加入 XML 站点地图。各平台自主决定抓取、收录、排名和引用结果。',
    },
  },
  {
    q: { en: 'What kind of backlink will I receive?', zh: '产品页提供哪种外链？' },
    a: {
      en: 'Free listings include a standard nofollow link. Fast-Track includes a permanent dofollow backlink to your website or app store listing. No reciprocal link or badge is required.',
      zh: '免费收录提供标准 nofollow 链接。极速收录提供指向官网或应用商店的永久 dofollow 外链，无需互链或展示徽章。',
    },
  },
  {
    q: { en: 'Can I update a published listing?', zh: '如何更新产品资料？' },
    a: {
      en: 'Contact support with your listing URL and the changes you need. If your free submission was declined, address the review feedback and submit it again.',
      zh: '请将收录页链接及需要修改的内容发给客服。免费提交未通过时，可根据审核意见修改后重新提交。',
    },
  },
  {
    q: { en: 'Does Fast-Track include votes or advertising?', zh: '极速收录包含投票或广告位吗？' },
    a: {
      en: 'Fast-Track products appear ahead of standard listings on the weekly board. Votes determine order within each group. Ads are separate weekly bookings. When a campaign ends, your listing and backlink stay live.',
      zh: '周榜中极速收录产品优先于标准收录，同组内根据票数排序。广告位按周另购，到期后产品页和外链继续保留。',
    },
  },
  {
    q: { en: 'When can I request a refund?', zh: '哪些情况可以申请退款？' },
    a: {
      en: 'We refund incorrect charges and undelivered placements. Once a listing or ad is live, a change of mind or lower traffic than expected does not qualify for a refund. See our billing terms for details.',
      zh: '错误扣款或未交付展示位可退款。收录或广告上线后，不因改变主意或流量未达预期退款，详见计费条款。',
    },
  },
]

export const listingBenefits: { title: Pair; body: Pair }[] = [
  {
    title: { en: 'Permanent Dofollow Backlink for SEO Growth', zh: '永久 Dofollow 外链' },
    body: {
      en: 'Fast-Track gives readers a direct link to your website or app store listing. Your backlink stays active after launch week, with no renewal fees.',
      zh: '极速收录让读者直接访问官网或应用商店。发布周结束后外链仍长期有效，无需续费。',
    },
  },
  {
    title: { en: 'A Dedicated SEO-Optimized Product Page', zh: '独立的 SEO 优化产品页' },
    body: {
      en: 'Submit software product details once. A dedicated URL, feature descriptions and structured data help search engines and AI services understand your product. Listings can also showcase screenshots and pricing when available.',
      zh: '一次提交即可获得独立网址。功能介绍与结构化数据帮助搜索引擎与 AI 服务理解产品用途，有相应资料时也可展示截图和价格。',
    },
  },
  {
    title: { en: 'Instant Publishing on Launch Day', zh: '发布当天立即上线' },
    body: {
      en: 'Coordinate your listing with a release or announcement. Fast-Track publishes as soon as payment is confirmed. Free submissions go live after manual approval.',
      zh: '配合新版本发布或推广计划，极速收录在付款确认后立即上线。免费提交需先通过人工审核。',
    },
  },
  {
    title: { en: 'Built for AI Tools, SaaS and Indie Apps', zh: '面向 AI 工具、SaaS 和独立应用' },
    body: {
      en: 'Reach people comparing AI generators, developer tools and mobile apps. DirTool combines an AI tool directory and a SaaS directory with categories organized around what buyers need to do.',
      zh: '覆盖正在比较生成式 AI、开发者工具与移动应用的用户。DirTool 按使用场景整合 AI 工具目录和 SaaS 目录，帮助买家发现产品。',
    },
  },
]

/* -------------------------------------------------------------------------
   what a plan costs, in minor units

   Two spellings reach this function and both have to land on the same number:
   the submit form posts `paid` (the pricing page's word for that column) while
   the catalogue calls the same tier `featured`. A legacy `plan: 'ad'` is the
   old board charge, now Billboard Standard — same $29, one-time, not a week.

   Checkout reads the amount from here, never from the request body — a client
   that can name its own price is not a price.
------------------------------------------------------------------------- */

const PLAN_ALIASES: Record<string, string> = { paid: 'featured' }

export function planAmountCents(plan: string): number {
  const slug = PLAN_ALIASES[plan] ?? plan
  // Legacy `ad` had no slot. It was one week of the board at $29. That product
  // is now Billboard Standard, still $29, and no longer a weekly rental.
  // Self-serve sidebar bookings do not go through this function.
  if (slug === 'ad') return billboardStandardCents()
  const tier = tiers.find((t) => t.id === slug)
  return tier ? tier.amountCents : 0
}

/** Campaign price for a listing tier, or the regular price when it has none. */
export function planSaleAmountCents(plan: string): number {
  const slug = PLAN_ALIASES[plan] ?? plan
  if (slug === 'ad') return billboardStandardCents()
  const tier = tiers.find((t) => t.id === slug)
  return tier ? (tier.saleCents ?? tier.amountCents) : 0
}

/**
 * What a weekly placement costs, in minor units.
 *
 * Returns 0 for anything the pricing page does not sell — an unknown slot,
 * three weeks, a negative number. `0` means "nothing to pay", and the checkout
 * route turns that into a 409 instead of opening a session. The client sends
 * `slot` and `weeks`, never an amount; this is the only place that decides it.
 */
export function adPriceCents(slot: string, weeks: number): number {
  if (!Number.isInteger(weeks) || !(AD_WEEK_OPTIONS as readonly number[]).includes(weeks)) return 0
  const plan = adPlans.find((a) => a.id === slot)
  if (!plan) return 0
  return weeks === plan.bundleWeeks ? plan.bundleCents : plan.weeklyCents * weeks
}

/** Campaign price for a weekly ad slot, or the regular price when it has none. */
export function adSalePriceCents(slot: string, weeks: number): number {
  // The launch-board ad has no campaign price. Checkout charges `weeklyCents`.
  if (slot === 'board') return adPriceCents(slot, weeks)
  if (!Number.isInteger(weeks) || !(AD_WEEK_OPTIONS as readonly number[]).includes(weeks)) return 0
  const plan = adPlans.find((a) => a.id === slot)
  if (!plan) return 0
  if (weeks === plan.bundleWeeks) return plan.saleBundleCents ?? plan.bundleCents
  return (plan.saleWeeklyCents ?? plan.weeklyCents) * weeks
}

/** Display string for a computed charge, e.g. 9900 → "$99.00". */
export function formatAdPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

/** A single checkout for a Boost listing and one reserved sidebar week. */
export const LAUNCH_BUNDLE = {
  cents: 1299,
  endsAt: Date.parse('2027-01-01T00:00:00+08:00'),
  startsAt: Date.parse('2026-12-15T00:00:00+08:00'),
} as const

export function bundleActive(now = Date.now()): boolean {
  return now >= LAUNCH_BUNDLE.startsAt && now < LAUNCH_BUNDLE.endsAt
}
