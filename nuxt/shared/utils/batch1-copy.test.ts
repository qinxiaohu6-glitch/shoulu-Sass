/**
 * Batch 1 copy and submit-prefill checks. Prices and the campaign deadline
 * are asserted as unchanged.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { englishCount } from './english-count.ts'
import { listingDocumentTitle, textWidth } from './listing-title.ts'

const here = dirname(fileURLToPath(import.meta.url))

function read(path: string): string {
  return readFileSync(join(here, path), 'utf8')
}

const L1 = 'A free submission waits for review. A paid submission is one payment and goes live when payment succeeds. No subscription, no renewal.'
const L2 =
  'A free submission waits for the owner. A paid submission goes live when the one-time payment succeeds. Product and app submissions use the same rule.'
const L2_ZH =
  '免费提交等站长审核。付费提交在一次性付款成功后上线。产品提交和应用提交用同一规则。'
const MEDIAN = 'For submissions that have already been reviewed.'
const MEDIAN_ZH = '仅针对已经审完的提交。'

test('L1 and L2 are the approved sentences on the home and pricing FAQ', () => {
  const home = read('../../app/pages/index.vue')
  const pricing = read('../../shared/content/pricing.ts')
  const pricingPage = read('../../app/pages/pricing.vue')
  assert.equal(home.includes(L1), true)
  assert.equal(home.includes(L2), true)
  assert.equal(home.includes(L2_ZH), true)
  assert.equal(pricing.includes(L2), true)
  assert.equal(pricing.includes(L2_ZH), true)
  assert.equal(pricingPage.includes('A paid submission goes live when payment succeeds.'), true)
  assert.equal(home.includes('usually 7–14 days'), false)
  assert.equal(home.includes('通常 7–14 天'), false)
  assert.equal(home.includes('若走发票'), false)
  assert.equal(pricing.includes('usually reviewed in 7–14 days'), false)
})

test('the stats median qualifier ships with the new FAQ', () => {
  const stats = read('../../app/pages/stats.vue')
  assert.equal(stats.includes(MEDIAN), true)
  assert.equal(stats.includes(MEDIAN_ZH), true)
})

test('listing checkout and the pay toast do not promise an email', () => {
  const checkout = read('../../server/api/payments/checkout.post.ts')
  const pay = read('../../app/composables/usePayment.ts')
  const sentence = 'Could not open the payment page — try again in a moment.'
  const sentenceZh = '暂时打不开付款页面，请稍后再试。'
  assert.equal(checkout.includes(sentence), true)
  assert.equal(checkout.includes(sentenceZh), true)
  assert.equal(pay.includes(sentence), true)
  assert.equal(pay.includes(sentenceZh), true)
  assert.equal(pay.includes("reason === 'unconfigured'"), true)
  for (const text of [checkout, pay]) {
    assert.equal(text.includes('we will email you how to pay'), false, text.slice(0, 40))
    assert.equal(text.includes('邮件告诉你付款方式'), false)
    assert.equal(text.includes('Request invoice'), false)
    assert.equal(text.includes('Invoice confirmed'), false)
    assert.equal(text.includes('索取发票'), false)
  }
})

test('a closed Billboard page does not promise an email or an invoice', () => {
  const page = read('../../app/pages/billboard.vue')
  const checkout = read('../../server/api/billboard/checkout.post.ts')
  for (const text of [page, checkout]) {
    assert.equal(text.includes('we will email you how to pay'), false)
    assert.equal(text.includes('邮件告诉你付款方式'), false)
    assert.equal(text.includes('Request invoice'), false)
    assert.equal(text.includes('索取发票'), false)
  }
  assert.match(page, /New bids are closed/)
  assert.match(checkout, /billboard_closed/)
  assert.match(checkout, /New Billboard bids are closed/)
  assert.equal(page.includes('Live the second you pay'), false)
  assert.equal(page.includes('付款即上线'), false)
  const pricing = read('../../shared/content/pricing.ts')
  const pricingPage = read('../../app/pages/pricing.vue')
  assert.equal(pricing.includes('Manual review, usually 7–14 days'), false)
  assert.equal(pricing.includes('人工审核，通常 7–14 天'), false)
  assert.equal(pricing.includes('Reviewed by hand'), false)
  assert.equal(pricing.includes('When the owner approves it'), true)
  assert.equal(pricing.includes('Not for sale'), false)
  assert.equal(pricing.includes('Live on payment'), false)
  assert.equal(pricingPage.includes('Live the second you pay'), false)
  assert.equal(pricingPage.includes('付款即上线'), false)
})

test('the public primary path does not ask for an invoice', () => {
  const files = [
    '../../app/pages/index.vue',
    '../../app/pages/pricing.vue',
    '../../app/pages/billboard.vue',
    '../../app/pages/submit.vue',
    '../../app/components/BlackFridayDeal.vue',
    '../../app/components/BillboardClaimDialog.vue',
    '../../app/components/directory/SubmitForm.vue',
    '../../shared/content/pricing.ts',
  ]
  for (const file of files) {
    const text = read(file)
    for (const phrase of ['Request invoice', 'Invoice confirmed', '索取发票']) {
      assert.equal(text.includes(phrase), false, `${file} still contains ${phrase}`)
    }
  }
})

test('llms.txt and ai.txt describe the live directory and do not hard-code 0 or 49', () => {
  const llms = read('../../server/routes/llms.txt.ts')
  const ai = read('../../server/routes/ai.txt.ts')
  const opening =
    'A directory of software products. Every listing has its own page with what the product does, its category, and its maker.'
  assert.equal(llms.includes(opening), true)
  assert.equal(ai.includes(opening), true)
  assert.equal(llms.includes('publicStats'), true)
  assert.equal(llms.includes('publicListingIndex'), true)
  assert.equal(ai.includes('publicStats'), true)
  assert.equal(llms.includes('lists 0'), false)
  assert.equal(llms.includes('lists 49'), false)
  assert.equal(llms.includes('AI products'), false)
  assert.equal(llms.includes('webhook'), false)
  assert.equal(llms.includes('${SITE}/alternatives'), true)
  assert.equal(ai.includes('and its pricing'), false)
  assert.equal(read('../../server/routes/zh/llms.txt.ts').includes("sendRedirect(event, '/llms.txt', 301)"), true)
})

test('a product title is the name and one-liner, cut to fit a result', () => {
  assert.equal(
    listingDocumentTitle('YouTranscripts', 'Turn videos into transcripts'),
    'YouTranscripts — Turn videos into transcripts',
  )
  // A title that fits is not touched.
  assert.equal(listingDocumentTitle('Name', 'A short line'), 'Name — A short line')
  // One that does not is cut to the width a result shows, ellipsis included.
  const title = listingDocumentTitle('Name', 'x'.repeat(80))
  assert.equal(textWidth(title), 60)
  assert.equal(title.endsWith('…'), true)
  assert.equal(title.includes('Features'), false)
  assert.equal(title.includes('Pricing'), false)
  assert.equal(title.includes('Alternatives'), false)
  const page = read('../../app/pages/products/[slug].vue')
  assert.equal(page.includes('listingDocumentTitle'), true)
  assert.equal(page.includes('Features, Pricing & Alternatives'), false)
})

test('a chinese title is cut on width, not on character count', () => {
  const title = listingDocumentTitle('Claude', '注重思考的 AI 助手，擅长写作、研究、编程与长文档处理。')
  // 28 characters, but 56 columns: a character count would have let it through.
  assert.equal(title.length > 60, false)
  assert.equal(textWidth(title) <= 60, true)
  assert.equal(title.endsWith('…'), true)
  assert.equal(title.startsWith('Claude — 注重思考的'), true)
})

test('english counters use the singular only for 1', () => {
  assert.equal(englishCount(1, 'tool'), 'tool')
  assert.equal(englishCount(2, 'tool'), 'tools')
  assert.equal(englishCount(0, 'spot'), 'spots')
  assert.equal(englishCount(1, 'maker'), 'maker')
  assert.equal(englishCount(1, 'category', 'categories'), 'category')
  const categories = read('../../app/pages/categories/index.vue')
  const billboard = read('../../app/pages/billboard.vue')
  const stats = read('../../app/pages/stats.vue')
  assert.equal(categories.includes('englishCount(card.count, \'tool\')'), true)
  assert.equal(billboard.includes('englishCount(ranked.length, \'spot\')'), true)
  assert.equal(stats.includes('englishCount(row.billboard_confirmed, \'spot\')'), true)
  assert.equal(categories.includes('{count} tools'), false)
})

test('the blog is an empty state and the ShipAny posts are gone', () => {
  const blog = read('../../shared/content/blog.ts')
  const page = read('../../app/pages/blog/index.vue')
  const bodies = read('../../app/utils/blogBodies.ts')
  assert.equal(blog.includes('what-is-shipany'), false)
  assert.equal(blog.includes('blocks-vs-components'), false)
  assert.equal(blog.includes('ShipAny TanStack'), false)
  assert.match(blog, /BLOG_POST_SLUGS = \[\]/)
  assert.equal(page.includes('Blog · dirtool'), true)
  assert.equal(page.includes('Notes from dirtool. New posts will show up here.'), true)
  assert.equal(page.includes('No posts yet. Check back here for product notes and listing guides.'), true)
  assert.equal(bodies.includes('ShipAny'), false)
  assert.equal(read('../../app/pages/blog/[slug].vue').includes('statusCode: 404'), true)
})

test('submit opens on a URL draft and signs in only to save or pay', () => {
  const page = read('../../app/pages/submit.vue')
  const form = read('../../app/components/directory/SubmitForm.vue')
  assert.equal(page.includes('Submit a product · dirtool'), true)
  assert.equal(
    page.includes('Paste your URL first. We draft the listing. Sign in only when you save it or pay.'),
    true,
  )
  assert.equal(page.includes('Submit a product'), true)
  assert.equal(
    page.includes(
      'Paste the product URL. We draft a title, description, and icon from the public page. You edit anything that is wrong, then sign in to save or pay.',
    ),
    true,
  )
  assert.equal(form.includes('Product URL'), true)
  assert.equal(form.includes('placeholder="https://"'), true)
  assert.equal(form.includes('Draft listing'), true)
  assert.equal(form.includes("'/api/fetch-meta'"), true)
  assert.equal(
    form.includes('We could not read that page. You can still add the name, description, and icon yourself.'),
    true,
  )
  assert.equal(form.includes('List for free · $0'), false)
  assert.equal(form.includes('Pay ${quote.priceLabel}'), true)
  assert.equal(form.includes('Sign in with Google to save this draft'), true)
  assert.equal(form.includes('Sign in with Google to pay'), true)
  assert.equal(form.includes('Nothing is stored until you sign in and save.'), true)
  assert.equal(form.includes('The form stays closed until you are signed in.'), false)
  assert.equal(form.includes('/api/tools/preview'), false)
  const pricing = read('../../shared/content/pricing.ts')
  assert.equal(
    pricing.includes('Paste the URL first. We draft the listing. Sign in only to save or pay.'),
    true,
  )
  assert.equal(pricing.includes('Submitted in 30 seconds'), false)
  assert.equal(pricing.includes('30 seconds'), false)
})

test('directory regular prices, campaign prices and the deadline stay pinned', () => {
  const campaign = read('../content/campaign.ts')
  const pricing = read('../content/pricing.ts')
  assert.match(campaign, /endsAt: '2026-12-01T06:59:00\+08:00'/)
  assert.match(pricing, /amountCents: 0/)
  assert.match(pricing, /amountCents: 499/)
  assert.equal(pricing.includes('amountCents: 1000'), false)
  assert.match(pricing, /amountCents: 1900/)
  assert.match(pricing, /amountCents: 3900/)
  assert.match(pricing, /amountCents: 6900/)
  assert.equal(pricing.includes('saleCents: 499'), false)
  assert.match(pricing, /weeklyCents: 999/)
  assert.match(pricing, /bundleCents: 3996/)
  assert.equal(/saleWeeklyCents:\s*\d/.test(pricing), false)
  assert.equal(/saleBundleCents:\s*\d/.test(pricing), false)
})
