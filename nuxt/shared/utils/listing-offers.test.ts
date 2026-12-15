import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listingOffer, listingFaq } from './listing-offers.ts'
import { effectiveQuote } from './pricing-effective.ts'
import { waffoChargeProducts } from '../payments/waffo-amount.ts'
import { faqPageSchema, schemaJson } from './schema.ts'

test('public plans, FAQs and merchant products use the checkout price in both locales', () => {
  const charge = effectiveQuote('listing', 'boost')
  const sku = waffoChargeProducts().find(product => product.plan === 'boost' && product.amountCents === charge.amountCents)
  assert.ok(sku)
  assert.equal(sku.name, `dirtool — Submission ${sku.amount} USD`)
  for (const zh of [true, false]) {
    const free = listingOffer('free', zh)
    const boost = listingOffer('boost', zh)
    assert.equal(free.price, effectiveQuote('listing', 'free').priceLabel)
    assert.equal(boost.price, charge.priceLabel)
    assert.equal(boost.features.length, free.features.length)
    assert.match(free.features.join(' '), /nofollow/)
    assert.match(boost.features.join(' '), /dofollow/)
    const faq = listingFaq(zh)
    assert.ok(faq.some(({ a }) => a.includes(boost.price)))
    assert.ok(listingFaq(zh, '$17.25').some(({ a }) => a.includes('$17.25')))
    const schema = faqPageSchema(faq.map(({ q, a }) => ({ question: q, answer: a })))
    assert.deepEqual(schema.mainEntity.map(item => item.acceptedAnswer.text), faq.map(item => item.a))
  }
})

test('structured descriptions preserve the text without closing a script tag', () => {
  const sample = { description: 'HTML </script> & <b>text</b>' }
  assert.ok(!schemaJson(sample).includes('<'))
  assert.deepEqual(JSON.parse(schemaJson(sample)), sample)
})
