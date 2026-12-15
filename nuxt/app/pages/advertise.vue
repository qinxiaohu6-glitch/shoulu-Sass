<script setup lang="ts">
/**
 * /advertise — four real placements, each with a drawn preview and a checkout
 * path that already exists. Prices come from effectiveQuote, the same function
 * checkout uses. Written review has no self-serve price in the pricing table,
 * so this page does not invent one.
 */
import { centsLabel } from '~~/shared/content/campaign'
import { adPriceCents } from '~~/shared/content/pricing'
import { effectiveQuote } from '~~/shared/utils/pricing-effective'

const { pick } = useLang()
const localePath = useLocalePath()

const cards = computed(() => {
  const board = centsLabel(adPriceCents('board', 1))
  const side = effectiveQuote('sidebar', '1')
  const boost = effectiveQuote('listing', 'boost')
  return [
    {
      id: 'board',
      kicker: 'BOARD',
      title: pick('发布榜广告', 'Launch board ad'),
      price: `${board}${pick('/周', '/wk')}`,
      when: pick('付款成功后排期', 'Scheduled when payment succeeds'),
      body: pick(
        '前三名下面一条赞助横幅。每周一个品牌，周一到周日，不会自动续费。',
        'One sponsored banner under the top 3. One brand per week, Monday to Sunday. It does not renew.',
      ),
      to: `${localePath('/book-ad')}?slot=board&weeks=1`,
      cta: pick('预订一周', 'Book a week'),
      preview: 'billboard' as const,
    },
    {
      id: 'sidebar',
      kicker: 'SIDEBAR',
      title: pick('右栏一周', 'Sidebar for a week'),
      price: `${side.priceLabel}${pick('/周', '/wk')}`,
      when: pick('付款成功后自动排期', 'Scheduled when payment succeeds'),
      body: pick(
        '首页和最新收录页的右栏。按周，同一周不卖两次。',
        'The rail on the homepage and the just-added feed. Weekly, and not sold twice in the same week.',
      ),
      to: `${localePath('/book-ad')}?slot=sidebar&weeks=1`,
      cta: pick('选一周', 'Pick a week'),
      preview: 'sidebar' as const,
    },
    {
      id: 'review',
      kicker: 'REVIEW',
      title: pick('撰稿评测', 'Written review'),
      price: pick('编辑确认后报价', 'Quoted after editorial review'),
      when: pick('邮件交付。未发布可退。', 'Delivered by email. Refunded if it is not published.'),
      body: pick(
        '一篇站内评测。这里没有自助标价，避免写一个结账收不到的数字。',
        'An on-site review. There is no self-serve price here, so this page does not invent a charge.',
      ),
      to: localePath('/guest-post'),
      cta: pick('看说明', 'Read how it works'),
      preview: 'review' as const,
    },
    {
      id: 'boost',
      kicker: 'BOOST',
      title: pick('提交', 'Submission'),
      price: boost.priceLabel,
      when: pick('付费提交，付款成功后自动发布', 'Paid submission, published when payment succeeds'),
      body: pick(
        '付费提交：永久 dofollow 反链。一次付清，不是订阅。也可以免费提交，需人工审核。',
        'Publish instantly with Fast-Track and get a permanent dofollow backlink for a one-time fee. Free listings are available after manual review.',
      ),
      to: `${localePath('/submit')}?plan=boost`,
      cta: pick('去提交', 'Submit'),
      preview: 'featured' as const,
    },
  ]
})

useSeo({
  title: computed(() => pick('投放 · DirTool', 'Advertise · DirTool')),
  description: computed(() =>
    pick(
      '发布榜广告、右栏、评测和一次提交。价格与结账实付相同。不承诺排名或流量。',
      'A launch-board ad, a sidebar ad, a written review, and a one-time submission. The price matches checkout. No promise of rank or traffic.',
    ),
  ),
})
</script>

<template>
  <div class="container adv">
    <section class="mk-hero mk-hero--compact">
      <p class="mk-eyebrow">{{ pick('买完长什么样', 'What you are buying') }}</p>
      <h1 class="mk-h1">{{ pick('四种露出方式。有标价的写出价格；书面评论由编辑报价。', 'Four ways to show up. Listed prices where we have them; a written review is quoted by an editor.') }}</h1>
      <p class="mk-sub">
        {{ pick('预览是画出来的，不是真实客户。一次付款，安全结账。不承诺排名、流量或权重。', 'The previews are drawn, not a real customer. One-time payment, secure checkout. No promise of rankings, traffic, or authority.') }}
      </p>
    </section>

    <article v-for="card in cards" :key="card.id" class="adv-card">
      <div>
        <p class="adv-kicker">{{ card.kicker }}</p>
        <h2>{{ card.title }}</h2>
        <p class="adv-price">{{ card.price }}</p>
        <p>{{ card.body }}</p>
        <p class="adv-when">{{ card.when }}</p>
        <p class="adv-pay">{{ pick('安全结账 · 以结账页金额为准', 'Secure checkout · price confirmed at checkout') }}</p>
        <NuxtLink class="btn btn--primary" :to="card.to">{{ card.cta }}</NuxtLink>
      </div>
      <div class="adv-preview" :data-kind="card.preview" aria-hidden="true">
        <div v-if="card.preview === 'billboard'" class="mock mock-board">
          <b>BILLBOARD</b>
          <span>Sample product</span>
          <em>{{ card.price.split(' / ')[0] }}</em>
        </div>
        <div v-else-if="card.preview === 'sidebar'" class="mock mock-side">
          <b>SIDEBAR</b>
          <span>Logo · one line</span>
        </div>
        <div v-else-if="card.preview === 'review'" class="mock mock-review">
          <b>/blog/sample-review</b>
          <span>{{ pick('评测页地址示意', 'A sample review URL') }}</span>
        </div>
        <div v-else class="mock mock-feature">
          <b>FEATURED</b>
          <span>{{ pick('目录置顶卡', 'Pinned directory card') }}</span>
        </div>
      </div>
    </article>
  </div>
</template>

<style scoped>
.adv-card {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(220px, 0.9fr);
  gap: 24px;
  margin: 0 0 18px;
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--card);
}
.adv-kicker { margin: 0; font-size: 11px; font-weight: 800; letter-spacing: 0.12em; color: #b45309; }
.adv-card h2 { margin: 6px 0; font-size: 26px; letter-spacing: -0.03em; }
.adv-price { margin: 0 0 8px; font-size: 20px; font-weight: 700; }
.adv-when, .adv-pay { color: var(--muted-foreground); font-size: 13px; }
.adv-preview { display: grid; place-items: center; border-radius: 16px; background: #fff7e6; min-height: 160px; }
.mock { width: min(100%, 280px); padding: 16px; border-radius: 14px; background: #111; color: #fff; }
.mock b { display: block; color: #fde68a; font-size: 11px; letter-spacing: 0.08em; }
.mock span { display: block; margin-top: 8px; }
.mock em { font-style: normal; color: #fde68a; }
@media (max-width: 800px) {
  .adv-card { grid-template-columns: 1fr; }
}
</style>
