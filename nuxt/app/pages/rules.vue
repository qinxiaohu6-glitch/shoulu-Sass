<script setup lang="ts">
/**
 * /rules — how the board, the votes, the links and the ad slots actually work.
 *
 * This page exists because the one question a paid directory cannot dodge is
 * "can I buy a rank?". Writing the answer down, in the same numbers the code
 * uses, is cheaper than answering it in support tickets — and it is the only
 * version of that promise a visitor can check against the site's behaviour.
 *
 * Every statement here is copied from the implementation, not from the sales
 * copy. When a rule changes, change it here in the same commit:
 *   - one vote per person per product per ISO week → `server/utils/votes.ts`
 *   - sign-in required to vote                 → `server/api/vote.post.ts`
 *   - board ordered by this week's votes       → `shared/utils/catalog.ts` `boardRows`
 *   - review times, pins, link types, prices   → `shared/content/pricing.ts`
 *   - ad slots run Monday to Sunday, 7 days    → `server/utils/ad-bookings.ts`
 */
import { centsLabel } from '~~/shared/content/campaign'
import { adPriceCents } from '~~/shared/content/pricing'
import { effectiveQuote } from '~~/shared/utils/pricing-effective'

const { pick } = useLang()
const boardLabel = centsLabel(adPriceCents('board', 1))
const sideLabel = effectiveQuote('sidebar', '1').priceLabel
const bundleLabel = effectiveQuote('sidebar', '4').priceLabel
const premiumBundle = centsLabel(adPriceCents('board', 4))
const localePath = useLocalePath()

useSeo({
  title: computed(() => pick('排名与收录规则 · dirtool', 'Ranking rules · dirtool')),
  description: computed(() =>
    pick(
      '每周榜单怎么算、票怎么记、链接是 dofollow 还是 nofollow、付费会不会改变排名 —— 全部写在这里。',
      'How the weekly board is counted, how votes are recorded, which links are dofollow, and whether paying changes rank — all of it, in one place.',
    ),
  ),
})

interface RuleSection {
  id: string
  heading: string
  lead?: string
  items: string[]
}

const sections = computed<RuleSection[]>(() => [
  {
    id: 'board',
    heading: pick('每周榜单', 'The weekly board'),
    lead: pick(
      '榜单按 ISO 周计算，周一开新一周。上周的结果归档保留，不会被覆盖。',
      'The board runs on ISO weeks and a new one opens every Monday. Last week’s result is archived, not overwritten.',
    ),
    items: [
      pick(
        '一周从周一 00:00 UTC 开始，到周日 23:59 UTC 结束。',
        'A week runs Monday 00:00 UTC to Sunday 23:59 UTC.',
      ),
      pick(
        '榜单按当周票数从高到低排序；展示的票数只统计当周，不是累计票。',
        'The board is ordered by this week’s votes, high to low. The number shown counts this week only, not all time.',
      ),
      pick(
        '周结束后名次锁定并归档，历史周不会被重新计算。',
        'When the week closes, the order is locked and archived. Past weeks are never recalculated.',
      ),
    ],
  },
  {
    id: 'votes',
    heading: pick('投票', 'Votes'),
    items: [
      pick(
        '必须登录才能投票；未登录的投票请求会被直接拒绝，不会静默丢弃。',
        'You must be signed in to vote. An anonymous vote is refused outright, not silently dropped.',
      ),
      pick(
        '同一个人对同一个产品，一周只能记一票。重复提交不会累加。',
        'One person gets one vote per product per week. Sending it twice does not count twice.',
      ),
      pick(
        '一票就是一票 —— 不按账号年龄加权，也不隐藏票数。',
        'A vote is worth one — it is not weighted by account age, and counts are never hidden.',
      ),
      pick(
        '票数不是评分。本站没有星级、没有打分，请不要把票数当成质量分。',
        'A vote is not a rating. There are no stars and no scores here; do not read the count as a quality score.',
      ),
    ],
  },
  {
    id: 'review',
    heading: pick('收录与审核', 'Listing and review'),
    lead: pick(
      '免费提交等站长审核。付费提交在付款成功后上线。任何收录上线后仍受可接受使用政策约束，我们保留编辑与下架的权利。',
      'A free submission waits for the owner. A paid submission goes live when payment succeeds. Every listing stays subject to the Acceptable Use Policy after it goes live, and we may edit or remove it.',
    ),
    items: [
      pick(
        '产品提交和应用提交都可以免费提交。免费提交等站长批准后才上线，站长也可以不批准。',
        'Product and app submissions can both be free. A free submission goes live only when the owner approves it.',
      ),
      pick(
        '6.99 美元的提交在付款成功后上线，包含永久 dofollow。标准、精选和专业档已停售；已经付款的置顶保留到原定日期结束。',
        'The $6.99 submission goes live when payment succeeds and includes a permanent dofollow link. Standard, Featured, and Pro are no longer sold; a pin already paid for stays until its end date.',
      ),
      pick(
        '会被拒绝或上线后下架的：垃圾站、只为反链的提交、诈骗与恶意软件与钓鱼、成人内容、骚扰与仇恨、违法商品或服务、赌博、不是你的产品、打不开的站点、重复域名。',
        'Rejected or taken down after publication: spam, submissions made only for the backlink, scams, malware and phishing, adult content, harassment and hate, illegal goods or services, gambling, products you do not own, unreachable sites, and duplicate domains.',
      ),
      pick(
        '完整清单与处置方式见《服务条款》的可接受使用政策。',
        'The full list, and what happens when it is enforced, is in the Acceptable Use Policy in our terms.',
      ),
    ],
  },
  {
    id: 'links',
    heading: pick('链接政策', 'Link policy'),
    items: [
      pick(
        '付费提交：永久 dofollow，不挂 badge、不复查。',
        'A paid submission: a permanent dofollow link, with no badge and no re-checking.',
      ),
      pick(
        '已经在架的收录保持原有链接属性。新的免费提交默认 nofollow，站长可以改成 dofollow。新的付费提交是永久 dofollow。',
        'Listings already on the site keep the link attribute they already have. A new free submission is nofollow unless the owner changes it. A new paid submission is a permanent dofollow.',
      ),
      pick(
        '已经付款的精选档在目录页和分类页置顶 7 天，专业档在分类页置顶 90 天。到期后链接不变。这两档已停售。',
        'A Featured listing already paid for stays pinned on the directory and its category for 7 days. Pro stays pinned on its category for 90 days. The link does not change when the pin ends. Those plans are no longer sold.',
      ),
    ],
  },
  {
    id: 'paying',
    heading: pick('付费不买票', 'Paying does not buy votes'),
    lead: pick(
      '付费买的是 dofollow 链接，以及那一周的广告位。它买不到票。',
      'Paying buys a dofollow link, and a week of ad display when you book a slot. It does not buy votes.',
    ),
    items: [
      pick(
        '付费不会增加票数，也不会改变任何一票的权重。',
        'A payment adds no votes and changes no vote’s weight.',
      ),
      pick(
        '首页周榜和每周榜上，已经付款的收录排在站长手动批准的收录前面。手动批准的不会排到付费收录前面，也不会占掉付费收录的名次。同一组里票数多的排前面。',
        'On the homepage board and the weekly board, a listing that has been paid stays ahead of every listing the owner approved by hand. A manual approval does not rank above a paid listing or take its place. Inside each group, more votes rank higher.',
      ),
      pick(
        '目录页的排序（付费在前、然后是精选）和这两张榜不是同一张表。广告位不占投票名次。',
        'Directory order, paid then featured, is a different list. An ad slot does not take a vote rank.',
      ),
    ],
  },
  {
    id: 'ads',
    heading: pick('广告位', 'Ad slots'),
    lead: pick(
      '发布榜、右栏和 APP 广告位都按周租，周一起算，展示 7 天。一周后撤下广告，页面留下。Billboard 已停止新出价。',
      'The launch board, the sidebar and the app showcase are rented by the week, starting Monday, for seven days. When the week ends the ad comes down and the page stays. New Billboard bids are closed.',
    ),
    items: [
      pick(
        `右栏 ${sideLabel}/周，发布榜和 App 展示位各 ${boardLabel}/周。发布榜是前三名下面一条横幅，每周一个品牌。不插进每周投票榜。已经付款的 Billboard 仍留在 Billboard 页。`,
        `The sidebar costs ${sideLabel} per week. The launch board and app showcase each cost ${boardLabel} per week. The launch board is one banner under the top 3, one brand per week. It is not inserted into the weekly vote list. A Billboard bid already paid stays on the Billboard page.`,
      ),
      pick(
        `连订 4 周右栏为 ${bundleLabel}，发布榜和 App 展示位各为 ${premiumBundle}，即周价乘 4。一周结束后撤下广告，产品页或应用页继续留在站上，外链保持永久 dofollow。`,
        `Four weeks cost ${bundleLabel} for the sidebar or ${premiumBundle} for the board or app showcase, four times the weekly price. When the week ends the ad comes down. The product or app page stays, and its outbound link stays a permanent dofollow.`,
      ),
      pick(
        '广告素材带 rel="sponsored nofollow"。付费提交的页面外链是永久 dofollow。',
        'The ad creative carries rel="sponsored nofollow". The page link from a paid submission is a permanent dofollow.',
      ),
      pick(
        '买广告位不需要先提交产品，也不需要登录；广告位不参与榜单排名。',
        'Booking a slot needs neither a submission nor an account, and a slot never affects board rank.',
      ),
      pick(
        '同一周同一个位置只卖一次；已被占用的周不会出现在可选列表里。',
        'One slot, one week, one buyer. A week that is already taken does not appear as available.',
      ),
    ],
  },
  {
    id: 'billing',
    heading: pick('计费与退款', 'Billing and refunds'),
    items: [
      pick(
        '全部是一次性付款：没有订阅、没有自动续费、没有积分。',
        'Everything is a one-time payment: no subscription, no auto-renewal, no credits.',
      ),
      pick(
        '退款条件、审核时限与到账时间写在《服务条款》的计费章节，按那一份执行。',
        'The refund conditions, review deadlines and payout times are in the billing section of our terms, and that is the version that applies.',
      ),
      pick(
        '因违反可接受使用政策被下架的付费收录不予退款。',
        'A paid listing removed for breaking the Acceptable Use Policy is not refunded.',
      ),
    ],
  },
])

/** The two documents the rules defer to, linked once so the copy can just name them. */
const termsHref = computed(() => `${localePath('/terms-of-service')}#acceptable-use`)
const billingHref = computed(() => `${localePath('/terms-of-service')}#billing`)
</script>

<template>
  <div class="src-page">
    <section class="border-t border-border px-4 py-24 sm:py-32">
      <div class="mx-auto max-w-3xl">
        <div class="mb-16 text-center">
          <h1 class="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
            {{ pick('排名与收录规则', 'Ranking rules') }}
          </h1>
          <p class="mt-5 text-muted-foreground">
            {{
              pick(
                '这一页写的每一条都来自站点实际的运行逻辑，所以它和你在站上看到的行为一致。',
                'Every rule on this page comes from how the site actually runs, so it matches what you see on the site.',
              )
            }}
          </p>
        </div>

        <nav class="mb-14 rounded-2xl border border-border p-6" :aria-label="pick('目录', 'Contents')">
          <p class="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {{ pick('本页内容', 'On this page') }}
          </p>
          <ul class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <li v-for="section in sections" :key="section.id">
              <a :href="`#${section.id}`" class="text-foreground/80 underline-offset-4 hover:underline">
                {{ section.heading }}
              </a>
            </li>
          </ul>
        </nav>

        <div class="space-y-14">
          <section v-for="section in sections" :id="section.id" :key="section.id" class="scroll-mt-24">
            <h2 class="font-serif text-2xl font-normal tracking-tight sm:text-3xl">
              {{ section.heading }}
            </h2>
            <p v-if="section.lead" class="mt-3 text-sm leading-relaxed text-muted-foreground">
              {{ section.lead }}
            </p>
            <ul class="mt-6 space-y-3">
              <li
                v-for="item in section.items"
                :key="item"
                class="flex gap-3 text-sm leading-relaxed text-foreground/90"
              >
                <Icon name="check" :size="16" class="mt-0.5 shrink-0 text-muted-foreground" />
                <span>{{ item }}</span>
              </li>
            </ul>

            <!-- The review and billing sections both defer to the terms; linking
                 from the section that raises the question beats one link in a footer. -->
            <p v-if="section.id === 'review'" class="mt-4 text-sm">
              <NuxtLink :to="termsHref" class="underline underline-offset-4 hover:text-foreground">
                {{ pick('阅读可接受使用政策', 'Read the Acceptable Use Policy') }}
              </NuxtLink>
            </p>
            <p v-if="section.id === 'billing'" class="mt-4 text-sm">
              <NuxtLink :to="billingHref" class="underline underline-offset-4 hover:text-foreground">
                {{ pick('阅读计费、退款与取消条款', 'Read the billing, refund and cancellation terms') }}
              </NuxtLink>
            </p>
          </section>
        </div>

        <section class="mt-16 border-t border-border pt-10">
          <h2 class="font-serif text-xl font-normal tracking-tight">
            {{ pick('还有问题？', 'Still unsure?') }}
          </h2>
          <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
            {{
              pick(
                '常见问题在「常见问答」里有短答案；规则之外的情况，发工单或邮件问我们。',
                'The FAQ has short answers to the common ones. For anything these rules do not cover, open a ticket or email us.',
              )
            }}
          </p>
          <div class="mt-5 flex flex-wrap gap-3">
            <NuxtLink
              :to="localePath('/faq')"
              class="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium transition hover:border-foreground/30"
            >
              {{ pick('常见问答', 'Questions') }}
            </NuxtLink>
            <NuxtLink
              :to="localePath('/pricing')"
              class="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium transition hover:border-foreground/30"
            >
              {{ pick('定价与广告位', 'Pricing and ad slots') }}
            </NuxtLink>
          </div>
        </section>
      </div>
    </section>
  </div>
</template>
