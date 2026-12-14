import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { textFloor } from './submit-limits.ts'
import {
  listingFollow,
  normalizeSubmissionPlan,
  outboundRel,
  submissionCopyIsRelaxed,
  submissionIsPublic,
} from './listing-policy.ts'

const here = dirname(fileURLToPath(import.meta.url))

test('free and boost are accepted, retired plans are not', () => {
  assert.deepEqual(normalizeSubmissionPlan('free'), { ok: true, plan: 'free' })
  assert.deepEqual(normalizeSubmissionPlan(''), { ok: true, plan: 'free' })
  assert.deepEqual(normalizeSubmissionPlan(undefined), { ok: true, plan: 'free' })
  assert.deepEqual(normalizeSubmissionPlan('boost'), { ok: true, plan: 'boost' })
  assert.deepEqual(normalizeSubmissionPlan('BOOST'), { ok: true, plan: 'boost' })
  assert.deepEqual(normalizeSubmissionPlan('nope'), { ok: true, plan: 'free' })
  assert.deepEqual(normalizeSubmissionPlan('standard'), { ok: false, code: 'plan_retired' })
  assert.deepEqual(normalizeSubmissionPlan('featured'), { ok: false, code: 'plan_retired' })
  assert.deepEqual(normalizeSubmissionPlan('pro'), { ok: false, code: 'plan_retired' })
})

test('an approved submission is public even when it has not been paid', () => {
  assert.equal(submissionIsPublic('approved'), true)
  assert.equal(submissionIsPublic('pending'), false)
  assert.equal(submissionIsPublic('rejected'), false)
})

test('unpaid listings are nofollow until the owner says otherwise; paid stays dofollow', () => {
  assert.equal(listingFollow({ paidAt: null, plan: 'free', linkFollow: '' }), 'nofollow')
  assert.equal(listingFollow({ paidAt: null, plan: 'boost', linkFollow: '' }), 'nofollow')
  assert.equal(listingFollow({ paidAt: null, plan: 'free', linkFollow: 'dofollow' }), 'dofollow')
  assert.equal(listingFollow({ paidAt: null, plan: 'free', linkFollow: 'nofollow' }), 'nofollow')
  assert.equal(listingFollow({ paidAt: 10, plan: 'boost', linkFollow: 'nofollow' }), 'dofollow')
  assert.equal(listingFollow({ paidAt: 10, plan: 'free', linkFollow: '' }), 'nofollow')
})

test('catalogue rows keep the link attribute is_paid already implied', () => {
  assert.equal(outboundRel(undefined, true), 'noopener noreferrer')
  assert.equal(outboundRel(undefined, false), 'nofollow noopener noreferrer')
  assert.equal(outboundRel('dofollow', false), 'noopener noreferrer')
  assert.equal(outboundRel('nofollow', true), 'nofollow noopener noreferrer')
})

test('app copy skips the free-queue length floor so a short store blurb can be submitted', () => {
  assert.equal(submissionCopyIsRelaxed(false, 'app'), true)
  assert.equal(submissionCopyIsRelaxed(false, 'website'), false)
  assert.equal(submissionCopyIsRelaxed(true, 'website'), true)
  const appFloor = textFloor(submissionCopyIsRelaxed(false, 'app'), 120)
  const siteFloor = textFloor(submissionCopyIsRelaxed(false, 'website'), 120)
  assert.equal(appFloor, 1)
  assert.equal(siteFloor, 120)
  assert.equal(27 >= appFloor, true)
  assert.equal(27 >= siteFloor, false)
})

test('the approved tab can still switch nofollow and dofollow', () => {
  const page = readFileSync(join(here, '../../app/pages/admin/submissions.vue'), 'utf8')
  const actions = page.slice(page.indexOf('#cell-actions'))
  assert.ok(actions.includes('follow_dofollow'))
  assert.ok(actions.includes('follow_nofollow'))
  assert.match(actions, /v-if="!row\.paid_at"/)
  const followAt = actions.indexOf('follow_dofollow')
  const pendingBeforeFollow = actions.slice(0, followAt)
  assert.equal(pendingBeforeFollow.includes('row.status === \'pending\''), true)
  assert.equal(/v-if="row\.status === 'pending'"[\s\S]{0,80}follow_dofollow/.test(actions), false)
})

test('queued free rows are not rewritten into a paid plan', () => {
  const submissions = readFileSync(join(here, '../../server/utils/submissions.ts'), 'utf8')
  const queue = readFileSync(join(here, './queue.ts'), 'utf8')
  assert.equal(submissions.includes('convertQueuedFreeSubmissions'), false)
  assert.equal(submissions.includes("SET plan = 'boost', awaiting_payment = 1"), false)
  assert.equal(queue.includes('CONVERT_QUEUED_FREE_SQL'), false)
  assert.equal(/UPDATE submissions[\s\S]{0,120}plan = 'boost'/.test(submissions), false)
})
