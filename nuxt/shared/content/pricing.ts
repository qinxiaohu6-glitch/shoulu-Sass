import { billboardStandardCents } from './billboard.ts'

/**
 * Canonical pricing table for standard purchases:
 * a submission at $6.99 once, and ads from $9.99 per week.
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
    name: { en: 'Free', zh: '免费' },
    tagline: {
      en: 'A product or an app page after review. The outbound link is nofollow unless the owner changes it.',
      zh: '审核通过后的产品页或应用页。外链默认 nofollow，站长可以改成 dofollow。',
    },
    price: '$0',
    amountCents: 0,
    unit: { en: 'forever', zh: '永远' },
    features: {
      en: ['Product and app submissions', 'Published when the owner approves it', 'Nofollow by default', 'The owner can switch that link to dofollow'],
      zh: ['产品提交和应用提交', '站长批准后上线', '默认 nofollow', '站长可以把这条外链改成 dofollow'],
    },
    cta: { en: 'Submit free', zh: '免费提交' },
  },
  {
    id: 'boost',
    name: { en: 'Submission', zh: '提交' },
    tagline: {
      en: 'A permanent product or app page, with a permanent dofollow backlink.',
      zh: '永久产品页或应用页，带永久 dofollow 反链。',
    },
    price: '$6.99',
    amountCents: 699,
    unit: { en: 'one-time', zh: '一次性' },
    features: {
      en: [
        'One-time payment',
        'Permanent product or app page',
        'Permanent dofollow backlink',
        'Live when payment succeeds',
      ],
      zh: [
        '一次性付款',
        '永久产品页或应用页',
        '永久 dofollow 反链',
        '付款成功后上线',
      ],
    },
    cta: { en: 'Submit', zh: '提交' },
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
      { en: 'When the owner approves it', zh: '站长批准后上线' },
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
    q: { en: 'Does a submission buy votes?', zh: '提交会买票吗？' },
    a: {
      en: 'No. Paying does not add votes. On the weekly board, a paid listing stays ahead of listings the owner approved by hand, and votes order each group.',
      zh: '不会。付款不增加票数。每周榜上，已经付款的收录排在站长手动批准的收录前面，同一组里再按票数排。',
    },
  },
  {
    q: { en: 'When does my launch go live?', zh: '我的发布什么时候上线？' },
    a: {
      en: 'A free submission waits for the owner. A paid submission goes live when the one-time payment succeeds. Product and app submissions use the same rule.',
      zh: '免费提交等站长审核。付费提交在一次性付款成功后上线。产品提交和应用提交用同一规则。',
    },
  },
  {
    q: { en: 'How do I get a dofollow link?', zh: '怎样获得 dofollow 反链？' },
    a: {
      en: 'The $6.99 submission includes a permanent dofollow backlink on the product or app page. A free submission is nofollow unless the owner changes it. You do not need to display a badge to keep a paid link. When an ad week ends, the ad comes down and that page link stays dofollow.',
      zh: '6.99 美元的提交包含产品页或应用页上的永久 dofollow 反链。免费提交默认 nofollow，站长可以改。不需要展示徽章来保留付费链接。广告周结束后，广告位撤下，页面上的这条链接仍是 dofollow。',
    },
  },
  {
    q: { en: 'Can I change the plan after I submit?', zh: '提交后还能改方案吗？' },
    a: {
      en: 'Product and app submissions use the same one-time price. The server calculates the amount; the browser cannot change what you are charged.',
      zh: '产品提交和应用提交用同一个一次性价格。金额由服务端计算，浏览器无法改写实际收费。',
    },
  },
  {
    q: { en: 'How do ad spots work?', zh: '广告位怎么运作？' },
    a: {
      en: 'The sidebar is $9.99 per week. The launch board and app showcase are $19.99 each per week, Monday through Sunday. Four weeks is four times that weekly price. Nothing renews. When the week ends, the ad placement ends. The product or app page stays. The outbound link on a paid submission stays a permanent dofollow. New Billboard bids are closed; a bid already paid stays on the board.',
      zh: '右栏每周 9.99 美元，发布榜和 App 展示位各为每周 19.99 美元，均从周一到周日。连订 4 周按周价乘 4。不会自动续费。一周结束后广告位撤下。产品页或应用页继续留在站上。付费提交的外链保持永久 dofollow。Billboard 新出价已关闭；已经付款的出价仍留在榜上。',
    },
  },
  {
    q: { en: 'Is anything a subscription?', zh: '有订阅吗？' },
    a: {
      en: 'No. A free submission has no charge. A paid submission is one payment. An ad slot is one week at a time, and nothing renews automatically.',
      zh: '没有。免费提交不收费。付费提交是一次付清。广告位按周购买，不会自动续费。',
    },
  },
  {
    q: { en: 'Can I get a refund?', zh: '可以退款吗？' },
    a: {
      en: 'If we do not deliver the placement, or we charge you in error, we refund it. After the listing or placement is live, we do not refund a change of mind or weak results. Full terms are in the billing section.',
      zh: '若我们没有交付展示位，或错误扣款，我们退款。收录或展示位上线后，不因改主意或效果不好退款。完整条款在计费章节。',
    },
  },
]

/**
 * The four lines that used to sit on the homepage under "What you get when
 * you list". They describe the listing; they are not a placement for sale,
 * so they live on the pricing page instead of the homepage grid.
 */
export const listingBenefits: { title: Pair; body: Pair }[] = [
  {
    title: { en: 'A dofollow link when you pay', zh: '付费即得 dofollow 反链' },
    body: {
      en: 'The submission fee includes a permanent dofollow backlink. The page stays online after an ad week ends.',
      zh: '提交费包含永久 dofollow 反链。广告周结束后，页面继续留在站上。',
    },
  },
  {
    title: { en: 'Readable by AI search', zh: 'AI 搜索读得懂' },
    body: {
      en: 'Every listing ships structured data and a plain-markdown copy, so ChatGPT and Perplexity can cite you.',
      zh: '每个收录都带结构化数据和纯文本版本，ChatGPT、Perplexity 这类 AI 搜索可以直接引用你。',
    },
  },
  {
    title: { en: 'A weekly shot at the top', zh: '每周一次冲榜机会' },
    body: {
      en: 'The board resets every Monday. The top three are highlighted on the home board and sit at the top of the weekly page — everyone starts level again each week.',
      zh: '榜单每周一重置。前三名在首页榜单里高亮，也排在周榜页最前 —— 每周重新开始，谁都有机会。',
    },
  },
  {
    title: { en: 'Paste the URL first', zh: '先粘贴网址' },
    body: {
      en: 'Paste the URL first. We draft the listing. Sign in only to save or pay.',
      zh: '先粘贴网址。我们起草收录。只在保存或付款时登录。',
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
