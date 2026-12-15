import test from 'node:test'
import assert from 'node:assert/strict'
import { LAUNCH_BUNDLE, bundleActive } from '../content/pricing.ts'
import { launchOffer, offerCountdown, offerDeadline, sidebarPeriod } from './launch-offer.ts'

test('homepage and submission quote the same one-time bundle against real individual prices', () => {
  assert.deepEqual(launchOffer(LAUNCH_BUNDLE.startsAt), { total: '$12.99', separate: '$16.98', saving: '$3.99' })
  assert.equal(bundleActive(LAUNCH_BUNDLE.startsAt - 1), false)
  assert.equal(bundleActive(LAUNCH_BUNDLE.startsAt), true)
  assert.equal(bundleActive(LAUNCH_BUNDLE.endsAt), false)
})

test('the sale expires at Shanghai midnight and the counter never restarts', () => {
  assert.deepEqual(offerCountdown(LAUNCH_BUNDLE.endsAt - 90061000), ['01', '01', '01', '01'])
  assert.deepEqual(offerCountdown(LAUNCH_BUNDLE.endsAt - 1), ['00', '00', '00', '01'])
  assert.deepEqual(offerCountdown(LAUNCH_BUNDLE.endsAt + 1), ['00', '00', '00', '00'])
  assert.equal(offerDeadline(false, true), '1 Jan')
  assert.match(offerDeadline(true), /00:00 UTC\+8/)
  assert.equal(sidebarPeriod('2026-12-28', false), 'Dec 28 – Jan 3')
})
