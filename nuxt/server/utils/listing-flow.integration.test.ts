/**
 * Free and paid submission flow against an in-memory database.
 *
 * Proves the owner can publish an unpaid app, switch its link, and that a
 * payment still publishes immediately as dofollow. Other queued rows and a
 * catalogue row are left alone.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { isHidden, setListingWeight, setOverride } from './overrides.ts'
import {
  adminRecord,
  confirmPayment,
  createSubmission,
  listPublishedTools,
  listSubmissions,
  publiclyListed,
  publicTool,
  reviewSubmission,
  setSubmissionFollow,
  SubmissionError,
  validate,
} from './submissions.ts'

const here = dirname(fileURLToPath(import.meta.url))

function schemaSql(includeLinkFollow = true): string {
  const sql = readFileSync(join(here, '../database/schema.sql'), 'utf8')
  if (includeLinkFollow) return sql
  const stripped = sql.replace(
    /\n  -- Owner override for an unpaid listing:[\s\S]*?\n  link_follow\s+TEXT\s+NOT NULL DEFAULT '',/,
    '',
  )
  if (stripped === sql || /\blink_follow\b/.test(stripped)) {
    throw new Error('could not remove link_follow from the schema')
  }
  return stripped
}

function openDb(includeLinkFollow = true) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schemaSql(includeLinkFollow))
  sqlite.prepare('INSERT INTO dir_tool (slug, status, is_paid, updated_at) VALUES (?, ?, ?, ?)').run('peachchat', 'approved', 1, 1)

  function statement(sql: string, params: unknown[] = []) {
    const norm = params.map((value) => (value === undefined ? null : typeof value === 'boolean' ? (value ? 1 : 0) : value))
    return {
      bind(...values: unknown[]) {
        return statement(sql, values)
      },
      async first<T>() {
        return (sqlite.prepare(sql).get(...norm) as T) ?? null
      },
      async all<T>() {
        return { results: sqlite.prepare(sql).all(...norm) as T[] }
      },
      async run() {
        const res = sqlite.prepare(sql).run(...norm)
        return { changes: Number(res.changes ?? 0) }
      },
    }
  }

  return {
    sqlite,
    db: {
      prepare: (sql: string) => statement(sql),
      async exec(sql: string) {
        sqlite.exec(sql)
      },
    },
  }
}

const appStore = {
  platform: 'android' as const,
  appId: 'com.example.flowtest',
  storeUrl: 'https://play.google.com/store/apps/details?id=com.example.flowtest',
  name: 'Flow Test',
  developer: 'Flow',
  description: 'Create & share with friends',
  icon: 'https://cdn.example.com/icon.png',
  screenshots: [] as string[],
  category: 'SOCIAL',
  genres: ['Social'],
  version: '1.0',
  updatedAt: '',
  releasedAt: '',
  priceLabel: 'Free',
  rating: 4.5,
  ratingCount: 10,
  size: '',
  minimumOsVersion: '',
  ageRating: '',
}

test('a short store blurb can be a free app submission and stays pending', async () => {
  assert.equal(appStore.description.length < 120, true)
  const clean = validate({
    listing_type: 'app',
    app_stores: [appStore],
    name: appStore.name,
    short: appStore.description,
    long: appStore.description,
    email: 'maker@example.com',
    logo: appStore.icon,
    plan: 'free',
  })
  assert.equal(clean.plan, 'free')
  assert.equal(clean.listing_type, 'app')

  const { db, sqlite } = openDb()
  sqlite.prepare(
    "INSERT INTO submissions (id, slug, url, domain, name, short, category, plan, status, created_at, updated_at) VALUES ('queued', 'queued-app', 'https://apps.apple.com/us/app/id1', 'apps.apple.com', 'Queued', 'Still waiting in the queue.', '', 'free', 'pending', 1, 1)",
  ).run()

  const row = await createSubmission(db, {
    listing_type: 'app',
    app_stores: [appStore],
    name: appStore.name,
    short: appStore.description,
    long: appStore.description,
    email: 'maker@example.com',
    logo: appStore.icon,
    maker: appStore.developer,
    plan: 'free',
  })
  assert.equal(row.plan, 'free')
  assert.equal(row.status, 'pending')
  assert.equal(row.paid_at, null)
  assert.equal(row.awaiting_payment, 0)
  assert.equal(publiclyListed(row), false)

  const published = await reviewSubmission(db, row.id, 'approve')
  assert.equal(published.status, 'approved')
  assert.equal(published.plan, 'free')
  assert.equal(published.paid_at, null)
  assert.equal(publiclyListed(published), true)
  assert.equal(publicTool(published).follow, 'nofollow')
  assert.equal(publicTool(published).is_paid, false)

  const dofollow = await setSubmissionFollow(db, row.id, 'dofollow')
  assert.equal(publicTool(dofollow).follow, 'dofollow')
  const nofollow = await setSubmissionFollow(db, row.id, 'nofollow')
  assert.equal(publicTool(nofollow).follow, 'nofollow')
  assert.equal(nofollow.status, 'approved')

  const queued = sqlite.prepare('SELECT plan, status, paid_at FROM submissions WHERE id = ?').get('queued') as {
    plan: string
    status: string
    paid_at: number | null
  }
  assert.equal(queued.plan, 'free')
  assert.equal(queued.status, 'pending')
  assert.equal(queued.paid_at, null)
  assert.equal(sqlite.prepare('SELECT is_paid, status FROM dir_tool WHERE slug = ?').get('peachchat')?.is_paid, 1)

  await setOverride(db, published.slug, 'hidden', true)
  assert.equal(await isHidden(db, published.slug), true)
  const weighted = await setListingWeight(db, published.slug, 40)
  assert.equal(weighted?.sort, 40)
  assert.equal(sqlite.prepare("SELECT status FROM submissions WHERE id = ?").get(row.id)?.status, 'approved')
})

test('a paid product still goes live on payment and stays dofollow', async () => {
  const { db } = openDb()
  const row = await createSubmission(db, {
    listing_type: 'website',
    url: 'https://flow-test.example.com',
    name: 'Flow Test Site',
    short: 'A tagline long enough for the free floor.',
    long: 'B'.repeat(140),
    category: 'chatbots',
    tags: ['API'],
    email: 'maker@example.com',
    logo: 'https://cdn.example.com/icon.png',
    plan: 'boost',
  })
  assert.equal(row.plan, 'boost')
  assert.equal(row.status, 'pending')
  assert.equal(row.awaiting_payment, 1)
  assert.equal(publiclyListed(row), false)

  const paid = await confirmPayment(db, row.id, 'ref-test')
  assert.equal(paid.status, 'approved')
  assert.equal(paid.paid_at != null, true)
  assert.equal(paid.awaiting_payment, 0)
  assert.equal(publiclyListed(paid), true)
  assert.equal(publicTool(paid).follow, 'dofollow')
  assert.equal(publicTool(paid).is_paid, true)
  await assert.rejects(
    () => setSubmissionFollow(db, row.id, 'nofollow'),
    (error: unknown) => error instanceof SubmissionError && error.code === 'follow_locked',
  )
})

test('a free website that meets the writing floor enters review and is not public yet', async () => {
  const { db } = openDb()
  const row = await createSubmission(db, {
    listing_type: 'website',
    url: 'https://free-site.example.com',
    name: 'Free Site',
    short: 'A tagline long enough for the free floor.',
    long: 'C'.repeat(140),
    category: 'chatbots',
    tags: ['API'],
    email: 'maker@example.com',
    logo: 'https://cdn.example.com/icon.png',
    plan: 'free',
  })
  assert.equal(row.status, 'pending')
  assert.equal(row.plan, 'free')
  assert.equal(row.awaiting_payment, 0)
  assert.equal(publiclyListed(row), false)
  assert.equal(publicTool(row).follow, 'nofollow')
})

test('a free website still has to clear the writing floor, and a retired plan is refused', () => {
  assert.throws(
    () =>
      validate({
        listing_type: 'website',
        url: 'https://short-copy.example.com',
        name: 'Short',
        short: 'Too brief',
        long: 'Also brief',
        category: 'chatbots',
        tags: ['API'],
        email: 'maker@example.com',
        logo: 'https://cdn.example.com/icon.png',
        plan: 'free',
      }),
    (error: unknown) => error instanceof SubmissionError && error.code === 'too_short',
  )
  assert.throws(
    () =>
      validate({
        listing_type: 'website',
        url: 'https://retired-plan.example.com',
        name: 'Retired',
        short: 'A tagline long enough for the free floor.',
        long: 'B'.repeat(140),
        category: 'chatbots',
        tags: ['API'],
        email: 'maker@example.com',
        logo: 'https://cdn.example.com/icon.png',
        plan: 'standard',
      }),
    (error: unknown) => error instanceof SubmissionError && error.code === 'plan_retired',
  )
})

test('public reads and the review list work before link_follow exists, and the owner can set it after approval', async () => {
  const { db, sqlite } = openDb(false)
  const columns = sqlite.prepare('PRAGMA table_info(submissions)').all() as { name: string }[]
  assert.equal(columns.some((column) => column.name === 'link_follow'), false)

  const row = await createSubmission(db, {
    listing_type: 'website',
    url: 'https://no-column.example.com',
    name: 'No Column',
    short: 'A tagline long enough for the free floor.',
    long: 'D'.repeat(140),
    category: 'chatbots',
    tags: ['API'],
    email: 'maker@example.com',
    logo: 'https://cdn.example.com/icon.png',
    plan: 'free',
  })
  const approved = await reviewSubmission(db, row.id, 'approve')
  assert.equal(publiclyListed(approved), true)
  assert.equal(publicTool(approved).follow, 'nofollow')

  const published = await listPublishedTools(db)
  assert.equal(published.find((tool) => tool.slug === approved.slug)?.follow, 'nofollow')

  const queue = await listSubmissions(db, 'approved')
  const visible = queue.find((item) => item.id === row.id)
  assert.ok(visible)
  assert.equal(adminRecord(visible).follow, 'nofollow')
  assert.equal(adminRecord(visible).status, 'approved')

  const changed = await setSubmissionFollow(db, row.id, 'dofollow')
  assert.equal(publicTool(changed).follow, 'dofollow')
  const back = await setSubmissionFollow(db, row.id, 'nofollow')
  assert.equal(publicTool(back).follow, 'nofollow')
  assert.equal(back.status, 'approved')
  const after = sqlite.prepare('PRAGMA table_info(submissions)').all() as { name: string }[]
  assert.equal(after.some((column) => column.name === 'link_follow'), true)
})
