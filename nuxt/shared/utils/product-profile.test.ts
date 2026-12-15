import assert from 'node:assert/strict'
import test from 'node:test'
import type { DetailItem, LocalizedTool, Tool } from '../types/catalog.ts'
import { translatedTagline, withProductNotes } from '../content/product-notes.ts'
import { featureLine, productBullets, productProfile } from './product-profile.ts'

function profile(long: string, features: DetailItem[]) {
  return productProfile({
    name: 'Example', short: 'Example — Desktop apps', long,
    detail: { features, how_to_use: [], faqs: [] },
  } as unknown as LocalizedTool)
}

test('recover collapsed lists and remove repeated names without splitting ordinary hyphenated text', () => {
  const list = '- Offline verification — Ed25519 - Self-service portal: Switch devices - Self-hosting'
  const row = profile(list, [{ title: 'X'.repeat(80), desc: '' }])
  assert.equal(row.short, 'Desktop apps')
  assert.equal(row.long, '')
  assert.deepEqual(row.detail.features, [
    { title: 'Offline verification', desc: 'Ed25519' },
    { title: 'Self-service portal', desc: 'Switch devices' },
    { title: 'Self-hosting', desc: '' },
  ])
  assert.deepEqual(productBullets('A self-service platform - with two parts - for teams'), [])
  assert.deepEqual(productBullets('• First\n• Second'), ['First', 'Second'])
  assert.equal(profile('A long-form overview.', []).long, 'A long-form overview.')
  assert.equal(featureLine('a'.repeat(100)).desc.length, 100)
})

test('preserve edited feature descriptions without duplicate bullet content', () => {
  const row = profile('- One - Two', [{ title: 'One', desc: '' }, { title: 'New', desc: 'Edited' }])
  assert.equal(row.long, '• Two')
  assert.equal(row.detail.features[1]?.desc, 'Edited')
})

test('translation never applies to a different site, changed headline or updated feature copy', () => {
  const ref = { slug: 'unionuser', url: 'https://unionuser.com/en/', short: 'UnionUser — Licensing Infrastructure for Desktop Apps' }
  assert.ok(translatedTagline(ref))
  assert.equal(translatedTagline({ ...ref, short: 'Updated' }), '')
  assert.equal(translatedTagline({ ...ref, url: 'https://example.com/' }), '')
  const edited = { ...ref, short_en: ref.short, short_zh: ref.short, long_en: 'Changed', long_zh: 'Changed',
    detail_en: { features: [{ title: 'New', desc: 'Updated feature' }] } } as unknown as Tool
  assert.equal(withProductNotes(edited).long_en, 'Changed')
  assert.equal(withProductNotes(edited).detail_en?.features?.[0]?.title, 'New')
})
