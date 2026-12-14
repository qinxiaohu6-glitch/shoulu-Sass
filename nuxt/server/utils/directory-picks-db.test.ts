/**
 * The detail-page query must match a full `publicTool` merge, without
 * selecting the long copy that made `/api/tools` heavy.
 */

import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { localizeTool, isoWeekId, tools } from '../../shared/utils/catalog.ts'
import { detailDirectory, popularPicks, relatedListings, visiblePick } from '../../shared/utils/directory-picks.ts'
import { rankOpenWeek } from '../../shared/utils/weekly-board.ts'
import { readWeekVotes } from './archive.ts'
import type { Db, DbStatement } from './db.ts'
import { loadDetailPicks, resolveDirectoryListings } from './directory-picks.ts'
import { loadEligibleListedAt } from './eligible-listings.ts'
import { loadOverrides } from './overrides.ts'
import { publiclyListed, publicTool, type SubmissionRow } from './submissions.ts'

const TODAY = '2026-12-14'
const LONG = 'L'.repeat(8000)
const DETAIL = JSON.stringify({ how_to_use: ['step'], features: [{ title: 't', desc: 'd'.repeat(500) }] })

function memoryDb(sqlLog?: string[]): Db {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`
    CREATE TABLE submissions (
      listing_type TEXT NOT NULL DEFAULT 'website',
      app_stores TEXT NOT NULL DEFAULT '[]',
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      url TEXT NOT NULL,
      domain TEXT NOT NULL,
      name TEXT NOT NULL,
      short TEXT NOT NULL,
      long_desc TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      email TEXT NOT NULL DEFAULT '',
      logo TEXT NOT NULL DEFAULT '',
      maker TEXT NOT NULL DEFAULT '',
      plan TEXT NOT NULL DEFAULT 'free',
      slot TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      paid_at INTEGER,
      payment_ref TEXT NOT NULL DEFAULT '',
      awaiting_payment INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      reviewed_at INTEGER,
      reviewer TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      ip_hash TEXT NOT NULL DEFAULT '',
      owner_sub TEXT NOT NULL DEFAULT '',
      owner_email TEXT NOT NULL DEFAULT '',
      detail_en TEXT NOT NULL DEFAULT '',
      detail_zh TEXT NOT NULL DEFAULT '',
      shots TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE votes (
      week TEXT NOT NULL,
      slug TEXT NOT NULL,
      voter TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (week, slug, voter)
    );
    CREATE TABLE tool_overrides (
      slug TEXT PRIMARY KEY,
      pin INTEGER NOT NULL DEFAULT 0,
      pin_until TEXT NOT NULL DEFAULT '',
      hidden INTEGER NOT NULL DEFAULT 0,
      sort INTEGER NOT NULL DEFAULT 0,
      removed INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
  `)
  return {
    prepare(sql: string): DbStatement {
      sqlLog?.push(sql)
      const stmt = sqlite.prepare(sql)
      let bound: unknown[] = []
      const api: DbStatement = {
        bind(...values: unknown[]) {
          bound = values
          return api
        },
        async first<T>() {
          return (stmt.get(...(bound as [])) as T | undefined) ?? null
        },
        async all<T>() {
          return { results: stmt.all(...(bound as [])) as T[] }
        },
        async run() {
          const info = stmt.run(...(bound as []))
          return { changes: Number(info.changes ?? 0) }
        },
      }
      return api
    },
    async exec(sql: string) {
      sqlite.exec(sql)
    },
  }
}

function row(partial: Partial<SubmissionRow> & Pick<SubmissionRow, 'id' | 'slug' | 'category'>): SubmissionRow {
  return {
    listing_type: 'website',
    app_stores: '[]',
    url: `https://${partial.slug}.example`,
    domain: `${partial.slug}.example`,
    name: partial.slug,
    short: `${partial.slug} short`,
    long_desc: LONG,
    tags: '[]',
    email: '',
    logo: `https://cdn.example/${partial.slug}.png`,
    maker: 'Maker',
    plan: 'free',
    slot: '',
    status: 'approved',
    paid_at: null,
    payment_ref: '',
    awaiting_payment: 0,
    created_at: 1_000,
    updated_at: 1_000,
    reviewed_at: null,
    reviewer: '',
    notes: '',
    ip_hash: '',
    owner_sub: '',
    owner_email: '',
    detail_en: DETAIL,
    detail_zh: DETAIL,
    shots: JSON.stringify([`https://cdn.example/${partial.slug}-shot.png`]),
    ...partial,
  }
}

function insert(db: Db, entry: SubmissionRow) {
  return db.prepare(
    `INSERT INTO submissions (
       listing_type, app_stores, id, slug, url, domain, name, short, long_desc, category, tags,
       logo, maker, plan, status, paid_at, created_at, updated_at, detail_en, detail_zh, shots
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    entry.listing_type,
    entry.app_stores,
    entry.id,
    entry.slug,
    entry.url,
    entry.domain,
    entry.name,
    entry.short,
    entry.long_desc,
    entry.category,
    entry.tags,
    entry.logo,
    entry.maker,
    entry.plan,
    entry.status,
    entry.paid_at,
    entry.created_at,
    entry.updated_at,
    entry.detail_en,
    entry.detail_zh,
    entry.shots,
  ).run()
}

function longCopyQuery(sql: string): boolean {
  const compact = sql.replace(/\s+/g, ' ').toLowerCase()
  if (!compact.includes('submissions')) return false
  return compact.includes('select *') || /\blong_desc\b|\bdetail_en\b|\bdetail_zh\b|\bapp_stores\b/.test(compact)
}

test('product picks match the full directory and do not select long copy', async () => {
  const sql: string[] = []
  const db = memoryDb(sql)
  const entries = [
    row({ id: 's1', slug: 'paid-coder', category: 'coding', plan: 'boost', paid_at: 50, created_at: 5_000 }),
    row({ id: 's2', slug: 'legacy-coder', category: 'Developer Tools', plan: 'free', created_at: 4_000 }),
    row({ id: 's3', slug: 'other-cat', category: 'image', created_at: 3_000, url: 'https://other.example' }),
    row({ id: 's4', slug: 'hidden-coder', category: 'coding', created_at: 6_000 }),
    row({ id: 's5', slug: 'unpaid-coder', category: 'coding', plan: 'boost', paid_at: null, created_at: 7_000 }),
    row({ id: 's6', slug: 'pending-coder', category: 'coding', status: 'pending', created_at: 8_000 }),
    row({ id: 's7', slug: 'app-coder', category: 'coding', listing_type: 'app', created_at: 9_000 }),
  ]
  for (const entry of entries) await insert(db, entry)

  await db.prepare(
    `INSERT INTO tool_overrides (slug, pin, pin_until, hidden, sort, removed, updated_at) VALUES
       ('hidden-coder', 0, '', 1, 0, 0, 1),
       ('legacy-coder', 1, '', 0, 0, 0, 1),
       ('paid-coder', 0, '', 0, 3, 0, 1)`,
  ).run()

  const week = isoWeekId()
  const votes: [string, number][] = [
    ['claude-code', 10],
    ['other-cat', 8],
    ['cursor', 4],
    ['hidden-coder', 7],
    ['app-coder', 20],
    ['paid-coder', 2],
  ]
  for (const [slug, n] of votes) {
    for (let i = 0; i < n; i += 1) {
      await db.prepare('INSERT INTO votes (week, slug, voter, created_at) VALUES (?,?,?,?)')
        .bind(week, slug, `voter-${slug}-${i}`, i + 1)
        .run()
    }
  }

  const mark = sql.length
  const actual = await loadDetailPicks(db, { slug: 'claude-code', category: 'coding', today: TODAY })
  const during = sql.slice(mark)
  assert.equal(during.some(longCopyQuery), false, during.filter(longCopyQuery).join('\n'))
  assert.equal(during.some((query) => /submissions/i.test(query) && /\bshots\b/i.test(query)), false)
  const submissionSql = during.filter((query) => query.toLowerCase().includes('from submissions'))
  assert.ok(submissionSql.length >= 1)
  for (const query of submissionSql) {
    const compact = query.replace(/\s+/g, ' ').toLowerCase()
    if (compact.includes('slug in')) {
      assert.match(compact, /\bname\b/)
      assert.doesNotMatch(compact, /long_desc/)
    } else {
      assert.doesNotMatch(compact, /\bname\b/)
      assert.doesNotMatch(compact, /\bshort\b/)
      assert.doesNotMatch(compact, /long_desc/)
    }
  }

  const overrides = await loadOverrides(db)
  const submitted = entries
    .filter((entry) => entry.listing_type === 'website' && publiclyListed(entry))
    .sort((a, b) => b.created_at - a.created_at)
    .map((entry) => publicTool(entry))

  for (const locale of ['en', 'zh'] as const) {
    const directory = detailDirectory(
      locale,
      overrides,
      submitted.map((entry) => localizeTool(entry, locale)),
      TODAY,
    )
    const ranking = rankOpenWeek(await readWeekVotes(db, week), await loadEligibleListedAt(db))
    const expectedRelated = relatedListings(directory, 'claude-code', 'coding')
    const expectedPopular = popularPicks(directory, ranking, 'claude-code')
    assert.deepEqual(
      actual.related.map((entry) => visiblePick(localizeTool(entry, locale))),
      expectedRelated.map(visiblePick),
    )
    assert.deepEqual(
      actual.popular.map((entry) => visiblePick(localizeTool(entry, locale))),
      expectedPopular.map(visiblePick),
    )
    if (locale === 'zh') {
      const cursor = actual.related.map((entry) => localizeTool(entry, 'zh')).find((entry) => entry.slug === 'cursor')
      const seed = tools.find((entry) => entry.slug === 'cursor')
      if (cursor && seed) assert.equal(cursor.short, seed.short_zh)
    }
  }

  assert.ok(actual.related.length <= 6)
  assert.ok(actual.popular.length <= 5)
  assert.equal(actual.related.some((entry) => entry.slug === 'hidden-coder'), false)
  assert.equal(actual.related.some((entry) => entry.slug === 'unpaid-coder'), false)
  assert.equal(actual.related.some((entry) => entry.slug === 'app-coder'), false)
  assert.equal(actual.related.some((entry) => entry.slug === 'other-cat'), false)
  assert.equal(actual.popular.some((entry) => entry.slug === 'claude-code'), false)
  assert.equal(actual.popular.some((entry) => entry.slug === 'app-coder'), false)
  const paid = actual.related.find((entry) => entry.slug === 'paid-coder')
  assert.equal(paid?.is_paid, true)
  assert.equal(paid?.long_en, '')
  assert.equal(paid?.long_zh, '')
  assert.deepEqual(paid?.shots, [])
  assert.equal(actual.related.some((entry) => entry.slug === 'legacy-coder'), true)
  for (const entry of [...actual.related, ...actual.popular]) {
    assert.equal(entry.long_en, '')
    assert.equal(entry.long_zh, '')
    assert.equal(entry.detail_en, undefined)
    assert.equal(entry.detail_zh, undefined)
  }
})

test('spotlight and collection lookup does not read long copy', async () => {
  const sql: string[] = []
  const db = memoryDb(sql)
  await insert(db, row({
    id: 's9',
    slug: 'new-widget',
    category: 'coding',
    url: 'https://www.Widget.example/app',
    domain: 'widget.example',
    name: 'Widget',
    short: 'A widget',
    created_at: 2_000,
    shots: JSON.stringify(['https://cdn.example/a.png', 'https://cdn.example/b.png']),
  }))
  const week = isoWeekId()
  await db.prepare('INSERT INTO votes (week, slug, voter, created_at) VALUES (?,?,?,?)').bind(week, 'new-widget', 'a', 1).run()
  await db.prepare('INSERT INTO votes (week, slug, voter, created_at) VALUES (?,?,?,?)').bind(week, 'new-widget', 'b', 2).run()
  await db.prepare('INSERT INTO votes (week, slug, voter, created_at) VALUES (?,?,?,?)').bind(week, 'cursor', 'c', 3).run()

  const mark = sql.length
  const detail = await resolveDirectoryListings(
    db,
    [{ listingSlug: 'old-slug', productUrl: 'https://widget.example/z' }],
    { mode: 'detail' },
  )
  assert.equal(detail[0]?.slug, 'new-widget')
  assert.equal(detail[0]?.name_en, 'Widget')
  assert.equal(detail[0]?.long_en, '')
  assert.deepEqual(detail[0]?.shots, [])
  assert.equal(detail[0]?.is_paid, false)

  const slugMiss = await resolveDirectoryListings(
    db,
    [{ listingSlug: 'old-slug', productUrl: 'https://widget.example/z' }],
    { mode: 'slug' },
  )
  assert.equal(slugMiss[0], null)

  const indexed = await resolveDirectoryListings(
    db,
    [
      { listingSlug: 'new-widget', productUrl: '' },
      { listingSlug: 'cursor', productUrl: '' },
    ],
    { mode: 'slug', shots: true, votes: true },
  )
  assert.equal(indexed[0]?.slug, 'new-widget')
  assert.deepEqual(indexed[0]?.shots, ['https://cdn.example/a.png', 'https://cdn.example/b.png'])
  assert.equal(indexed[0]?.votes_week, 2)
  assert.equal(indexed[1]?.slug, 'cursor')
  assert.equal(indexed[1]?.votes_week, tools.find((entry) => entry.slug === 'cursor')?.votes_week)
  assert.equal(indexed[1]?.shots[0], 'cursor.jpg')
  assert.equal(indexed[1]?.long_en, '')
  const cursorZh = localizeTool(indexed[1]!, 'zh')
  assert.equal(cursorZh.short, tools.find((entry) => entry.slug === 'cursor')?.short_zh)

  const during = sql.slice(mark)
  assert.equal(during.some(longCopyQuery), false, during.filter(longCopyQuery).join('\n'))
  assert.equal(during.some((query) => query.toLowerCase().includes('shots') && query.toLowerCase().includes('slug in')), true)
})
