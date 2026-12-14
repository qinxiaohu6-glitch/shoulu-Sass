import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { CONVERT_QUEUED_FREE_SQL, medianReviewDays, queueStats, UNPAID_QUEUE_WHERE } from './queue.ts'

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

test('queued free submissions become the paid plan and stay unpublished', () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`
    CREATE TABLE submissions (
      id TEXT PRIMARY KEY,
      plan TEXT,
      status TEXT,
      paid_at INTEGER,
      awaiting_payment INTEGER,
      updated_at INTEGER
    );
    CREATE TABLE dir_tool (slug TEXT PRIMARY KEY, is_paid INTEGER);
  `)
  const insert = sqlite.prepare(
    'INSERT INTO submissions (id, plan, status, paid_at, awaiting_payment, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
  insert.run('free-pending', 'free', 'pending', null, 0, 1)
  insert.run('free-live', 'free', 'approved', null, 0, 1)
  insert.run('free-rejected', 'free', 'rejected', null, 0, 1)
  insert.run('boost-unpaid', 'boost', 'pending', null, 1, 1)
  sqlite.prepare('INSERT INTO dir_tool (slug, is_paid) VALUES (?, ?)').run('peachchat', 1)

  const converted = sqlite.prepare(CONVERT_QUEUED_FREE_SQL).run(50)
  assert.equal(converted.changes, 1)

  const rows = sqlite.prepare('SELECT id, plan, status, paid_at, awaiting_payment FROM submissions ORDER BY id').all() as {
    id: string
    plan: string
    status: string
    paid_at: number | null
    awaiting_payment: number
  }[]
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]))
  assert.equal(byId['free-pending'].plan, 'boost')
  assert.equal(byId['free-pending'].status, 'pending')
  assert.equal(byId['free-pending'].paid_at, null)
  assert.equal(byId['free-pending'].awaiting_payment, 1)
  assert.equal(byId['free-live'].plan, 'free')
  assert.equal(byId['free-live'].status, 'approved')
  assert.equal(byId['free-rejected'].plan, 'free')
  assert.equal(byId['boost-unpaid'].plan, 'boost')
  assert.equal(sqlite.prepare('SELECT is_paid FROM dir_tool WHERE slug = ?').get('peachchat')?.is_paid, 1)
  assert.equal(CONVERT_QUEUED_FREE_SQL.includes('dir_tool'), false)
  assert.equal(/DELETE/i.test(CONVERT_QUEUED_FREE_SQL), false)
  assert.equal(CONVERT_QUEUED_FREE_SQL.includes("status = 'approved'"), false)

  const review = readFileSync(join(here, '../../server/utils/submissions.ts'), 'utf8')
  assert.match(review, /action === 'approve' && !row\.paid_at/)
  assert.match(review, /if \(!isPaidPlan\(row\.plan\)\) throw new SubmissionError\('payment_required'\)/)
  assert.match(review, /plan === 'free'/)
})
