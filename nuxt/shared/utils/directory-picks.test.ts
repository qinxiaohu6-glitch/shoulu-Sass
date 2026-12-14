/**
 * Detail pages must not rebuild related/popular from the full directory in
 * the page, and the shared helpers must match the old filter.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import type { Tool } from '../types/catalog.ts'
import { localizeTool, mergeDirectory, orderedTools, type OverrideView } from './catalog.ts'
import { popularPicks, relatedListings, visiblePick } from './directory-picks.ts'

const here = dirname(fileURLToPath(import.meta.url))
const read = (rel: string) => readFileSync(join(here, rel), 'utf8')

const overrides: OverrideView = { pinned: { 'paid-extra': '' }, hidden: ['hidden-one'], sort: { 'free-extra': 4 } }
const today = '2026-12-14'

function tool(partial: Partial<Tool> & Pick<Tool, 'slug' | 'category'>): Tool {
  return {
    name_en: partial.slug,
    name_zh: `${partial.slug}-zh`,
    short_en: `${partial.slug} short`,
    short_zh: `${partial.slug} 简介`,
    long_en: 'x'.repeat(2000),
    long_zh: 'y'.repeat(2000),
    url: `https://${partial.slug}.example`,
    logo: '',
    tags: [],
    status: 'approved',
    is_featured: false,
    is_paid: false,
    featured_until: '',
    votes_total: 0,
    votes_week: 0,
    created_at: '2026-01-01',
    maker: '',
    shots: [],
    listing_type: 'website',
    ...partial,
  }
}

test('related and popular helpers match the old full-list filter', () => {
  const submitted = [
    tool({ slug: 'paid-extra', category: 'coding', is_paid: true, created_at: '2026-12-01' }),
    tool({ slug: 'free-extra', category: 'coding', created_at: '2026-11-01' }),
    tool({ slug: 'other', category: 'image', created_at: '2026-12-02', votes_week: 9 }),
    tool({ slug: 'hidden-one', category: 'coding', created_at: '2026-12-03' }),
  ].map((entry) => localizeTool(entry, 'en'))

  const directory = mergeDirectory(orderedTools('en', overrides, today), submitted, overrides, today)
  const current = 'claude-code'
  const category = 'coding'

  const related = directory
    .filter((entry) => entry.slug !== current && entry.category === category)
    .slice(0, 6)
  const bySlug = new Map(directory.map((entry) => [entry.slug, entry]))
  const ranking = [
    { slug: 'claude-code', votes: 10 },
    { slug: 'other', votes: 9 },
    { slug: 'cursor', votes: 4 },
    { slug: 'hidden-one', votes: 3 },
    { slug: 'missing', votes: 0 },
  ]
  const popular = ranking
    .filter((row) => row.votes > 0)
    .map((row) => bySlug.get(row.slug))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .filter((entry) => entry.slug !== current)
    .slice(0, 5)

  assert.deepEqual(relatedListings(directory, current, category).map(visiblePick), related.map(visiblePick))
  assert.deepEqual(popularPicks(directory, ranking, current).map(visiblePick), popular.map(visiblePick))
  assert.equal(related.some((entry) => entry.slug === 'hidden-one'), false)
  assert.equal(related.some((entry) => entry.slug === 'other'), false)
  assert.equal(popular.some((entry) => entry.slug === current), false)
  assert.equal(popular[0]?.slug, 'other')
  assert.equal(related.some((entry) => entry.slug === 'paid-extra' && entry.is_paid), true)

  const zh = mergeDirectory(
    orderedTools('zh', overrides, today),
    submitted.map((entry) => localizeTool(entry, 'zh')),
    overrides,
    today,
  )
  const zhRelated = relatedListings(zh, current, category)
  const cursor = zhRelated.find((entry) => entry.slug === 'cursor')
  if (cursor) assert.equal(cursor.short, cursor.short_zh)
  const paid = zhRelated.find((entry) => entry.slug === 'paid-extra')
  assert.equal(paid?.name, 'paid-extra-zh')
})

test('detail pages no longer fetch the full submissions list', () => {
  const product = read('../../app/pages/products/[slug].vue')
  assert.equal(product.includes('useSubmittedTools'), false)
  assert.equal(product.includes('/api/tools'), false)
  assert.equal(product.includes('useBoardData'), false)
  assert.equal(
    product.includes("tool.is_paid ? 'noopener noreferrer' : 'nofollow noopener noreferrer'"),
    true,
  )
  assert.equal(product.includes('overrides.value'), true)
  assert.equal(product.includes('payload.value?.related'), true)
  assert.equal(product.includes('payload.value?.popular'), true)

  for (const page of [
    '../../app/pages/spotlights/[slug].vue',
    '../../app/pages/spotlights/index.vue',
    '../../app/pages/collections/[slug].vue',
    '../../app/pages/collections/index.vue',
  ]) {
    assert.equal(read(page).includes('useSubmittedTools'), false, page)
    assert.equal(read(page).includes('/api/tools'), false, page)
  }

  const app = read('../../app/pages/apps/[slug].vue')
  assert.equal(app.includes('useSubmittedTools'), false)
  assert.equal(
    app.includes("app.is_paid ? 'noopener noreferrer' : 'nofollow noopener noreferrer'"),
    true,
  )

  const pricing = read('../content/pricing.ts')
  assert.equal(pricing.includes("price: '$4.99'"), true)
  assert.equal(pricing.includes("price: '$9.99'"), true)
})
