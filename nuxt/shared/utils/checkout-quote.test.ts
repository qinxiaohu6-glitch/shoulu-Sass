import test from 'node:test'
import assert from 'node:assert/strict'
import { checkoutUrl } from './checkout-quote.ts'

test('only redirect when the returned total matches the price accepted at checkout', () => {
  const url = 'https://example.com/checkout'
  for (const total of [499, 699, 999, 2796, 1999, 7996]) {
    const result = { ok: true, amount_cents: total, url }
    assert.equal(checkoutUrl(result, total, false), url)
    assert.throws(() => checkoutUrl(result, total + 1, true), /differs/)
    assert.throws(() => checkoutUrl({ ...result, ok: false }, total, true), /Missing/)
  }
  assert.throws(() => checkoutUrl({ ok: true, url }, 499, false), /differs/)
})
