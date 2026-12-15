import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { CAMPAIGN, campaignActive } from '../content/campaign.ts'
import { AD_WEEK_OPTIONS, planAmountCents, bundleActive, LAUNCH_BUNDLE } from '../content/pricing.ts'
import { BILLBOARD_FLOOR_CENTS } from './billboard-bid.ts'
import { effectiveAdCents, effectiveAmountCents, effectiveQuote, listAmountCents } from './pricing-effective.ts'

const here = dirname(fileURLToPath(import.meta.url))
const before = Date.parse('2026-12-01T06:58:59+08:00')
const atEnd = Date.parse(CAMPAIGN.endsAt)

test('a submission is $6.99 once, before and after the campaign clock', () => {
  assert.equal(planAmountCents('boost'), 699)
  assert.equal(listAmountCents('listing', 'boost'), 699)
  assert.equal(effectiveAmountCents('listing', 'boost', before), 699)
  assert.equal(effectiveAmountCents('listing', 'boost', atEnd), 699)
  assert.equal(effectiveQuote('listing', 'boost', before).priceLabel, '$6.99')
  assert.equal(effectiveQuote('listing', 'boost', before).strikeLabel, null)
  const form = readFileSync(join(here, '../../app/components/directory/SubmitForm.vue'), 'utf8')
  assert.match(form, /SELECTABLE_PLANS = \[[^\]]*'free'[^\]]*'boost'/)
  assert.match(form, /DEFAULT_PLAN = 'boost'/)
  assert.match(form, /requestedPlan.value \|\| DEFAULT_PLAN/)
  const checkout = readFileSync(join(here, '../../server/api/payments/checkout.post.ts'), 'utf8')
  assert.match(checkout, /effectiveAmountCents\('listing', submission\.plan\)/)
})

test('launch pricing charges the campaign price and strikes the regular price', () => {
  assert.equal(CAMPAIGN.off, 0)
  assert.equal(BILLBOARD_FLOOR_CENTS, 999)
  assert.deepEqual([...AD_WEEK_OPTIONS], [1, 4])
  assert.equal(campaignActive(before), true)
  assert.equal(effectiveAmountCents('listing', 'free', before), 0)
  assert.equal(effectiveAmountCents('listing', 'standard', before), 900)
  assert.equal(effectiveAmountCents('listing', 'featured', before), 1900)
  assert.equal(effectiveAmountCents('listing', 'pro', before), 2900)
  assert.equal(effectiveAmountCents('sidebar', '1', before), 999)
  assert.equal(effectiveAmountCents('sidebar', '4', before), 3996)
  assert.equal(effectiveAmountCents('sidebar', '2', before), 0)
  assert.equal(effectiveAmountCents('billboard', 'floor', before), 999)
  assert.equal(effectiveAmountCents('billboard', 'entry', before), 1500)
  assert.equal(effectiveQuote('listing', 'standard', before).priceLabel, '$9')
  assert.equal(effectiveQuote('listing', 'standard', before).strikeLabel, '$19')
  assert.equal(effectiveQuote('listing', 'standard', before).amountCents, 900)
  assert.equal(effectiveQuote('listing', 'standard', before).listCents, listAmountCents('listing', 'standard'))
  assert.equal(effectiveQuote('listing', 'featured', before).priceLabel, '$19')
  assert.equal(effectiveQuote('listing', 'featured', before).strikeLabel, '$39')
  assert.equal(effectiveQuote('listing', 'pro', before).priceLabel, '$29')
  assert.equal(effectiveQuote('listing', 'pro', before).strikeLabel, '$69')
  assert.equal(effectiveQuote('sidebar', '1', before).priceLabel, '$9.99')
  assert.equal(effectiveQuote('sidebar', '1', before).strikeLabel, null)
  assert.equal(effectiveQuote('sidebar', '4', before).priceLabel, '$39.96')
  assert.equal(effectiveQuote('sidebar', '4', before).strikeLabel, null)
  assert.equal(effectiveQuote('billboard', 'floor', before).priceLabel, '$9.99')
  assert.equal(effectiveQuote('billboard', 'floor', before).strikeLabel, null)
  assert.equal(effectiveQuote('billboard', 'entry', before).strikeLabel, null)
})

test('the campaign clock drops the strike and returns to the regular price', () => {
  assert.equal(effectiveAmountCents('listing', 'standard', atEnd), 1900)
  assert.equal(effectiveAmountCents('billboard', 'floor', atEnd), 999)
  assert.equal(effectiveAmountCents('sidebar', '4', atEnd), listAmountCents('sidebar', '4'))
  assert.equal(effectiveAmountCents('sidebar', '1', atEnd), 999)
  assert.equal(effectiveQuote('listing', 'standard', atEnd).priceLabel, '$19')
  assert.equal(effectiveQuote('listing', 'standard', atEnd).strikeLabel, null)
  assert.equal(effectiveQuote('sidebar', '4', atEnd).priceLabel, '$39.96')
  assert.equal(effectiveQuote('sidebar', '4', atEnd).strikeLabel, null)
  assert.equal(campaignActive(before, false), false)
})

test('user-facing copy no longer sells the Black Friday percent-off', () => {
  const files = [
    '../../app/components/BlackFridayDeal.vue',
    '../../app/components/BlackFridayBar.vue',
    '../../app/components/CampaignFloat.vue',
    '../../app/pages/pricing.vue',
    '../../app/pages/billboard.vue',
    '../../app/pages/index.vue',
    '../../app/pages/faq.vue',
    '../../app/pages/rules.vue',
    '../../app/pages/advertise.vue',
    '../../app/pages/book-ad.vue',
    '../../shared/content/legal.ts',
    '../../server/routes/llms.txt.ts',
    '../../shared/utils/home-offers.ts',
  ]
  const banned = [
    '~30% OFF',
    '30% off',
    '50% off everything',
    '$34',
    '$65',
    '$13',
    'does not lower',
    '不降低',
    '地板不变',
    '不减地板',
    'Launch pricing',
    'LAUNCH PRICING',
    '上线定价',
    'cold-start',
    'Cold-start',
    '冷启动',
    '地板',
  ]
  for (const file of files) {
    const text = readFileSync(join(here, file), 'utf8')
    for (const phrase of banned) {
      assert.equal(text.includes(phrase), false, `${file} still contains ${phrase}`)
    }
    const amounts = text.matchAll(/\$29/g)
    for (const hit of amounts) {
      const window = text.slice(Math.max(0, hit.index - 80), hit.index)
      assert.match(window, /Pro|专业/, `${file} has a bare $29`)
    }
  }
})

test('new Billboard bids are closed on the page and the checkout route', () => {
  const page = readFileSync(join(here, '../../app/pages/billboard.vue'), 'utf8')
  const board = readFileSync(join(here, '../../server/api/billboard/checkout.post.ts'), 'utf8')
  assert.equal(page.includes('BillboardClaimDialog'), false)
  assert.equal(page.includes('Name your amount'), false)
  assert.equal(page.includes('Name your price'), false)
  assert.match(page, /New bids are closed/)
  assert.match(board, /billboard_closed/)
  assert.equal(/billboardBidDraft\(/.test(board), false)
  assert.equal(board.includes('from 15'), false)
})

test('fixed checkouts ignore a client amount; Billboard clamps a bid and does not discount it', () => {
  const listing = readFileSync(join(here, '../../server/api/payments/checkout.post.ts'), 'utf8')
  const ad = readFileSync(join(here, '../../server/api/payments/ad-checkout.post.ts'), 'utf8')
  const board = readFileSync(join(here, '../../server/api/billboard/checkout.post.ts'), 'utf8')
  assert.match(listing, /effectiveAmountCents\(/)
  assert.match(ad, /effectiveAdCents\(/)
  for (const source of [listing, ad]) {
    assert.equal(/body\??\.(amount|price|amount_cents)/.test(source), false)
  }
  assert.match(listing, /amount_cents: amountCents/)
  assert.match(board, /billboard_closed/)
  assert.equal(/billboardBidDraft\(/.test(board), false)
  assert.equal(/plan: 'billboard'/.test(board), false)
  assert.equal(/effectiveAmountCents\(/.test(board), false)
  assert.equal(/saleCents\(/.test(board), false)
})

test('the submit button quotes the campaign price, not the list price', () => {
  const form = readFileSync(join(here, '../../app/components/directory/SubmitForm.vue'), 'utf8')
  // `tier.price` is the regular price. The card beside the button and the
  // amount checkout charges both use the campaign quote, so reading the raw
  // field printed "$39" next to a card that said "$19" — the one number a
  // buyer checks before paying was the one that was wrong.
  assert.equal(/btn_pay', \{ price: selectedTier\.price \}/.test(form), false)
  assert.match(form, /btn_pay', \{ price: paidPrice \}/)
  assert.match(form, /planOptions\.value\.find\(\(entry\) => entry\.id === plan\.value\)\?\.price/)
})

test('the bundle is time-bounded and saves $3.99 off boost plus a sidebar week', () => {
  assert.equal(bundleActive(LAUNCH_BUNDLE.startsAt - 1), false)
  assert.equal(bundleActive(LAUNCH_BUNDLE.startsAt), true)
  assert.equal(bundleActive(LAUNCH_BUNDLE.endsAt - 1), true)
  assert.equal(bundleActive(Date.parse('2026-12-31T16:00:00Z')), false)
  assert.equal(LAUNCH_BUNDLE.cents, 1299)
  assert.equal(effectiveAmountCents('listing', 'boost') + effectiveAdCents('sidebar', 1) - LAUNCH_BUNDLE.cents, 399)
  for (const slot of ['board', 'app']) {
    assert.equal(effectiveAdCents(slot, 1), 1999)
    assert.equal(effectiveAdCents(slot, 4), 7996)
  }
})
