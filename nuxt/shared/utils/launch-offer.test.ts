import test from 'node:test'
import assert from 'node:assert/strict'
import { LAUNCH_BUNDLE, bundleActive } from '../content/pricing.ts'
import { claimLaunchOffer, launchOffer, offerCountdown, offerDeadline, sidebarPeriod } from './launch-offer.ts'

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

function newTab() {
  const entries = new Map<string, string>()
  const sessionStorage: Storage = {
    get length() { return entries.size },
    key: index => [...entries.keys()][index] ?? null,
    clear: () => entries.clear(),
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value) },
    removeItem: key => { entries.delete(key) },
  }
  return { sessionStorage }
}

test('new and returning visitors see the offer once in each fresh tab', () => {
  const first = newTab()
  assert.equal(claimLaunchOffer(first, 'navigate'), true)
  assert.equal(claimLaunchOffer(first, 'reload'), false)
  assert.equal(claimLaunchOffer(first, 'back_forward'), false)
  assert.equal(claimLaunchOffer(first), false) // SPA remount or language switch

  const localStorage = newTab().sessionStorage
  localStorage.setItem('dirtool:launch-offer', String(LAUNCH_BUNDLE.startsAt))
  const returning = { ...newTab(), localStorage }
  assert.equal(claimLaunchOffer(returning, 'navigate'), true)
  assert.equal(claimLaunchOffer(returning), false)
  assert.equal(claimLaunchOffer({ ...returning, ...newTab() }), true)
})

test('a reload or history restoration without a session marker stays quiet', () => {
  for (const navigation of ['reload', 'back_forward'] as const) {
    const tab = newTab()
    assert.equal(claimLaunchOffer(tab, navigation), false)
    assert.equal(claimLaunchOffer(tab), false)
  }
})

test('storage restrictions never cause a repeating popup', () => {
  assert.equal(claimLaunchOffer({
    get sessionStorage(): Storage { throw new Error('denied') },
  }), false)
  const tab = newTab()
  tab.sessionStorage.setItem = () => { throw new Error('quota') }
  assert.equal(claimLaunchOffer(tab), false)
})
