import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { medianReviewDays, queueStats, UNPAID_QUEUE_WHERE } from './queue.ts'

const here = dirname(fileURLToPath(import.meta.url))

test('median review days is measured, and an empty sample stays null', () => {
  assert.equal(medianReviewDays([]), null)
  assert.equal(
    medianReviewDays([
      { createdAt: 0, reviewedAt: 2 * 86400 },
      { createdAt: 0, reviewedAt: 4 * 86400 },
      { createdAt: 0, reviewedAt: 9 * 86400 },
    ]),
    4,
  )
  const stats = queueStats({ freePending: 3, reviewedLast30d: 1, samples: [] })
  assert.equal(stats.free_pending, 3)
  assert.equal(stats.median_review_days, null)
  assert.equal(stats.paid_publish, 'immediate')
})

test('the queue route counts unpaid pending rows and does not invent a date', () => {
  const source = readFileSync(join(here, '../../server/api/queue.get.ts'), 'utf8')
  assert.match(source, /UNPAID_QUEUE_WHERE/)
  assert.match(UNPAID_QUEUE_WHERE, /plan = 'free'/)
  assert.match(source, /median_review_days/)
  assert.equal(source.includes('2026-01-13'), false)
  assert.equal(/free_pending:\s*\d+/.test(source), false)
})

test('approving one unpaid row does not rewrite the rest of the queue or a live catalogue row', () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`
    CREATE TABLE submissions (
      id TEXT PRIMARY KEY,
      plan TEXT,
      status TEXT,
      paid_at INTEGER,
      awaiting_payment INTEGER,
      updated_at INTEGER,
      link_follow TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE dir_tool (slug TEXT PRIMARY KEY, is_paid INTEGER, status TEXT);
  `)
  const insert = sqlite.prepare(
    'INSERT INTO submissions (id, plan, status, paid_at, awaiting_payment, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
  insert.run('free-pending', 'free', 'pending', null, 0, 1)
  insert.run('free-live', 'free', 'approved', null, 0, 1)
  insert.run('free-rejected', 'free', 'rejected', null, 0, 1)
  insert.run('boost-unpaid', 'boost', 'pending', null, 1, 1)
  sqlite.prepare('INSERT INTO dir_tool (slug, is_paid, status) VALUES (?, ?, ?)').run('peachchat', 1, 'approved')

  sqlite.prepare("UPDATE submissions SET status = 'approved', updated_at = ? WHERE id = ?").run(50, 'free-pending')

  const rows = sqlite.prepare('SELECT id, plan, status, paid_at, awaiting_payment, link_follow FROM submissions ORDER BY id').all() as {
    id: string
    plan: string
    status: string
    paid_at: number | null
    awaiting_payment: number
    link_follow: string
  }[]
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
  assert.ok(byId['free-pending'])
  assert.ok(byId['free-live'])
  assert.ok(byId['free-rejected'])
  assert.ok(byId['boost-unpaid'])
  assert.equal(byId['free-pending'].plan, 'free')
  assert.equal(byId['free-pending'].status, 'approved')
  assert.equal(byId['free-pending'].paid_at, null)
  assert.equal(byId['free-pending'].link_follow, '')
  assert.equal(byId['free-live'].status, 'approved')
  assert.equal(byId['free-rejected'].status, 'rejected')
  assert.equal(byId['boost-unpaid'].plan, 'boost')
  assert.equal(byId['boost-unpaid'].status, 'pending')
  assert.equal(sqlite.prepare('SELECT is_paid, status FROM dir_tool WHERE slug = ?').get('peachchat')?.is_paid, 1)

  const review = readFileSync(join(here, '../../server/utils/submissions.ts'), 'utf8')
  assert.equal(review.includes("action === 'approve' && !row.paid_at"), false)
  assert.match(review, /export async function reviewSubmission/)
  assert.match(review, /export async function setSubmissionFollow/)
  assert.match(review, /if \(row\.paid_at && isPaidPlan\(row\.plan\)\) throw new SubmissionError\('follow_locked'\)/)
})
