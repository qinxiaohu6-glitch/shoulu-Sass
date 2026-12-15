import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { isoWeekId } from './iso-week.ts'
import {
  compareWeeklyPlacement,
  listingBoardWeekId,
  listingLiveAtMs,
  sortWeeklyPlacement,
} from './board-listing.ts'

const here = dirname(fileURLToPath(import.meta.url))
const read = (rel: string) => readFileSync(join(here, rel), 'utf8')

/**
 * The seven free listings the owner approved on 2026-12-15 Beijing time.
 * They were submitted on 2026-12-13, which is UTC week 50. Approval at
 * 06:45–06:46 Beijing is 22:45–22:46 UTC on 2026-12-14, which is week 51
 * (Dec 14 – Dec 20).
 */
const APPROVED_ON_DEC_15 = [
  'hamfirst',
  'mediatourl',
  'stylemirror-ai',
  'aura-flex-generator',
  'hanziview',
  'homework-tracker',
  'tattoo-lettering-generator',
] as const

const SUBMITTED_DEC_13 = Math.floor(Date.parse('2026-12-13T10:00:00+08:00') / 1000)
const APPROVED_0645 = Math.floor(Date.parse('2026-12-15T06:45:00+08:00') / 1000)
const APPROVED_0646 = Math.floor(Date.parse('2026-12-15T06:46:00+08:00') / 1000)

test('admin-approved free listings join the week of the approval, not the submission', () => {
  assert.equal(isoWeekId(new Date(SUBMITTED_DEC_13 * 1000)), '2026-W50')
  assert.equal(isoWeekId(new Date(APPROVED_0645 * 1000)), '2026-W51')
  assert.equal(isoWeekId(new Date(APPROVED_0646 * 1000)), '2026-W51')

  for (const [index, slug] of APPROVED_ON_DEC_15.entries()) {
    const reviewedAt = index % 2 === 0 ? APPROVED_0645 : APPROVED_0646
    const ms = listingLiveAtMs({
      plan: 'free',
      paidAt: null,
      reviewedAt,
      createdAt: SUBMITTED_DEC_13,
    })
    assert.equal(ms, reviewedAt * 1000, slug)
    assert.equal(
      listingBoardWeekId({ live_at: new Date(ms!).toISOString(), created_at: '2026-12-13' }),
      '2026-W51',
      slug,
    )
  }
})

test('a paid listing joins the week payment succeeded, even without an admin approval', () => {
  const submitted = Math.floor(Date.parse('2026-12-01T04:00:00Z') / 1000)
  const paidAt = Math.floor(Date.parse('2026-12-10T03:00:00Z') / 1000)
  assert.equal(isoWeekId(new Date(submitted * 1000)), '2026-W49')
  assert.equal(isoWeekId(new Date(paidAt * 1000)), '2026-W50')

  const ms = listingLiveAtMs({
    plan: 'boost',
    paidAt,
    reviewedAt: paidAt,
    createdAt: submitted,
  })
  assert.equal(ms, paidAt * 1000)
  assert.equal(listingBoardWeekId({ live_at: new Date(ms!).toISOString() }), '2026-W50')

  // A later admin click rewrites reviewed_at. The week stays on paid_at.
  const laterReview = Math.floor(Date.parse('2026-12-15T06:45:00+08:00') / 1000)
  const stable = listingLiveAtMs({
    plan: 'boost',
    paidAt,
    reviewedAt: laterReview,
    createdAt: submitted,
  })
  assert.equal(stable, paidAt * 1000)
  assert.equal(isoWeekId(new Date(stable!)), '2026-W50')
})

test('an older live row with no approval time stays on its created_at week', () => {
  const ms = listingLiveAtMs({ plan: 'free', paidAt: null, reviewedAt: null, createdAt: '2026-10-28' })
  assert.equal(ms, Date.parse('2026-10-28T00:00:00.000Z'))
  const week = listingBoardWeekId({ created_at: '2026-10-28' })
  assert.equal(week, isoWeekId(new Date('2026-10-28T00:00:00.000Z')))
  assert.notEqual(week, '')

  const catalogue = listingBoardWeekId({ created_at: '2026-10-05' })
  assert.equal(catalogue, isoWeekId(new Date('2026-10-05T00:00:00.000Z')))
  assert.notEqual(catalogue, '')
})

test('the seven Dec 15 approvals sit in week 51 behind a paid listing', () => {
  const paidLive = new Date(Date.parse('2026-12-14T08:00:00Z')).toISOString()
  const rows = [
    { slug: 'unionuser', live_at: paidLive, created_at: '2026-12-14', is_paid: true, votes: 1 },
    ...APPROVED_ON_DEC_15.map((slug, index) => ({
      slug,
      live_at: new Date((index % 2 === 0 ? APPROVED_0645 : APPROVED_0646) * 1000).toISOString(),
      created_at: '2026-12-13',
      is_paid: false,
      votes: 40 - index,
    })),
    { slug: 'old-hand-added', created_at: '2026-10-28', is_paid: false, votes: 0 },
  ]

  const week51 = rows.filter((row) => listingBoardWeekId(row) === '2026-W51')
  assert.deepEqual(
    week51.map((row) => row.slug).sort(),
    ['unionuser', ...APPROVED_ON_DEC_15].sort(),
  )
  assert.equal(listingBoardWeekId(rows.find((row) => row.slug === 'old-hand-added')!), '2026-W44')

  const placed = sortWeeklyPlacement(week51, (row, index) => ({
    slug: row.slug,
    paid: row.is_paid,
    votes: row.votes,
    order: index,
  })).map((row, index) => ({ slug: row.slug, rank: index + 1 }))

  assert.equal(placed[0]?.slug, 'unionuser')
  assert.equal(placed[0]?.rank, 1)
  for (const slug of APPROVED_ON_DEC_15) {
    const rank = placed.find((row) => row.slug === slug)?.rank ?? 0
    assert.ok(rank > 1, `${slug} took a paid rank`)
  }
  assert.equal(placed.length, 8)
})

test('a manual approval never ranks above a paid listing or takes its place', () => {
  const placed = sortWeeklyPlacement(
    [
      { slug: 'manual-many-votes', paid: false, highlighted: true, votes: 100, priorRank: 1, order: 0 },
      { slug: 'paid-few-votes', paid: true, highlighted: false, votes: 1, priorRank: 4, order: 1 },
      { slug: 'paid-boost', paid: true, highlighted: true, votes: 2, priorRank: 3, order: 2 },
      { slug: 'manual-quiet', paid: false, highlighted: false, votes: 0, priorRank: undefined, order: 3 },
    ],
    (row) => row,
  )
  assert.deepEqual(
    placed.map((row) => row.slug),
    ['paid-boost', 'paid-few-votes', 'manual-many-votes', 'manual-quiet'],
  )
  const paidRanks = placed.filter((row) => row.paid).map((row) => placed.indexOf(row))
  const manualRanks = placed.filter((row) => !row.paid).map((row) => placed.indexOf(row))
  assert.ok(Math.max(...paidRanks) < Math.min(...manualRanks))
})

test('tied paid listings keep highlight, then votes, then the earlier rank', () => {
  assert.ok(
    compareWeeklyPlacement(
      { slug: 'boost', paid: true, highlighted: true, votes: 1 },
      { slug: 'standard', paid: true, highlighted: false, votes: 9 },
    ) < 0,
  )
  assert.ok(
    compareWeeklyPlacement(
      { slug: 'more', paid: true, highlighted: true, votes: 4 },
      { slug: 'less', paid: true, highlighted: true, votes: 2 },
    ) < 0,
  )
})

test('homepage, weekly and the other rank surfaces use go-live week and paid placement', () => {
  const home = read('../../app/pages/index.vue')
  const weekly = read('../../app/pages/weekly.vue')
  const pricing = read('../../app/pages/pricing.vue')
  const product = read('../../app/pages/products/[slug].vue')
  const submissions = read('../../server/utils/submissions.ts')
  const eligible = read('../../server/utils/eligible-listings.ts')

  for (const page of [home, weekly]) {
    assert.match(page, /listingBoardWeekId/)
    assert.match(page, /sortWeeklyPlacement/)
  }
  assert.match(weekly, /!tool\.live_at/)
  const picks = read('../../app/components/TopPicks.vue')
  assert.match(picks, /sortWeeklyPlacement/)
  assert.match(picks, /paid: Boolean\(item\.tool\.is_paid\)/)
  assert.match(home, /live_at/)
  assert.equal(home.includes('weekOfCreatedAt'), false)
  assert.match(pricing, /sortWeeklyPlacement/)
  assert.doesNotMatch(product, /useSubmittedTools|useBoardData/)
  assert.match(read('../../server/utils/product-picks.ts'), /sortWeeklyPlacement/)
  assert.match(submissions, /listingLiveAtMs/)
  assert.match(submissions, /live_at:/)
  assert.match(submissions, /created_at: isoDate\(row\.created_at\)/)
  assert.match(eligible, /listingLiveAtMs/)
  assert.match(eligible, /paid_at/)
  assert.match(eligible, /reviewed_at/)
})
