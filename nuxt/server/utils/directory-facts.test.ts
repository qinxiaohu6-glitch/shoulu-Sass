/**
 * Every HTML page loads directory meta. The counts must match the full
 * directory list without reading translations.
 */

import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { slugify, tools } from '../../shared/utils/catalog.ts'
import type { Db, DbStatement } from './db.ts'
import { directoryToolFacts } from './directory.ts'
import { listDirectoryTools } from './directory.ts'

function memoryDb(sqlLog?: string[]): Db {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`
    CREATE TABLE dir_tool (
      slug TEXT PRIMARY KEY,
      url TEXT NOT NULL DEFAULT '',
      logo TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'approved',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_paid INTEGER NOT NULL DEFAULT 0,
      featured_until TEXT NOT NULL DEFAULT '',
      votes_total INTEGER NOT NULL DEFAULT 0,
      votes_week INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT '',
      maker TEXT NOT NULL DEFAULT '',
      shots TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE dir_tool_tr (
      slug TEXT NOT NULL,
      locale TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      short TEXT NOT NULL DEFAULT '',
      long_desc TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (slug, locale)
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

function tally(items: { category: string; tags: string[] }[]) {
  const byCategory = new Map<string, number>()
  const byTag = new Map<string, number>()
  for (const tool of items) {
    byCategory.set(tool.category, (byCategory.get(tool.category) ?? 0) + 1)
    for (const label of tool.tags) {
      const slug = slugify(label)
      byTag.set(slug, (byTag.get(slug) ?? 0) + 1)
    }
  }
  return {
    byCategory: [...byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    byTag: [...byTag.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  }
}

async function insertHead(
  db: Db,
  slug: string,
  category: string,
  tags: string,
  status: string,
) {
  await db.prepare(
    `INSERT INTO dir_tool (
       slug, url, logo, category, tags, status, is_featured, is_paid, featured_until,
       votes_total, votes_week, created_at, maker, shots, updated_at
     ) VALUES (?, '', '', ?, ?, ?, 0, 0, '', 0, 0, '', '', '[]', 1)`,
  ).bind(slug, category, tags, status).run()
  await db.prepare(
    `INSERT INTO dir_tool_tr (slug, locale, name, short, long_desc, detail, updated_at)
     VALUES (?, 'en', 'Name', 'Short', ?, '{}', 1)`,
  ).bind(slug, 'Z'.repeat(12000)).run()
}

test('an empty tool table counts the catalogue', async () => {
  const db = memoryDb()
  const facts = await directoryToolFacts(db)
  const full = await listDirectoryTools(db)
  assert.deepEqual(tally(facts), tally(full))
  assert.equal(facts.length, tools.length)
})

test('counts follow edited and deleted heads without reading translations', async () => {
  const sql: string[] = []
  const db = memoryDb(sql)
  await insertHead(db, 'cursor', 'image', '["Custom Tag"]', 'approved')
  await insertHead(db, 'claude-code', 'coding', '[]', 'deleted')
  const mark = sql.length
  const facts = await directoryToolFacts(db)
  const during = sql.slice(mark)
  const full = await listDirectoryTools(db)
  assert.deepEqual(tally(facts), tally(full))
  assert.equal(facts.some((fact) => fact.slug === 'claude-code'), false)
  const cursor = facts.find((fact) => fact.slug === 'cursor')
  assert.equal(cursor?.category, 'image')
  assert.deepEqual(cursor?.tags, ['Custom Tag'])
  assert.ok(during.some((query) => query.includes('SELECT slug, category, tags, status FROM dir_tool')))
  assert.equal(during.some((query) => query.includes('dir_tool_tr')), false)
  assert.equal(during.some((query) => query.toLowerCase().includes('long_desc')), false)
})
