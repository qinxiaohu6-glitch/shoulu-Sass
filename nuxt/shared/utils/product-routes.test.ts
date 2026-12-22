import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isReservedProductSlug, productRedirect } from './product-routes.ts'

test('old product URLs move to /products and the DR page stays', () => {
  assert.equal(productRedirect('/tools/claude'), '/products/claude')
  assert.equal(productRedirect('/tools/claude.html'), '/products/claude')
  assert.equal(productRedirect('/zh/tools/claude'), '/zh/products/claude')
  assert.equal(productRedirect('/zh/tools/claude.html'), '/zh/products/claude')
  assert.equal(productRedirect('/tools'), null)
  assert.equal(productRedirect('/tools/dr-checker'), null)
  assert.equal(productRedirect('/zh/tools/dr-checker'), null)
  assert.equal(productRedirect('/products/claude'), null)
  assert.equal(isReservedProductSlug('DR-Checker'), true)
  assert.equal(isReservedProductSlug('claude'), false)
})

import { canonicalHtmlPath, localizedPublicPath } from './product-routes.ts'
test('public URLs normalize in one hop without touching private or static paths', () => {
  for (const [old, target] of Object.entries({
    '/EN/Tools/ZipZax.HTML/': '/products/zipzax', '/zh/tools/notion-ai': '/products/notion-ai',
    '/zh/index.html': '/zh', '/zh/': '/zh', '/en': '/', '/tools.html': '/products',
    '/zh/products/unionuser': '/zh/products/unionuser', '/en/products/ABC/': '/products/abc',
    '/zh/apps/submit': '/zh/apps/submit', '/auth/Token': '/auth/Token', '/_nuxt/AsD.js': '/_nuxt/AsD.js',
  })) assert.equal(canonicalHtmlPath(old), target)
  assert.equal(localizedPublicPath('/zh/products/abc?x=y#faq'), '/products/abc?x=y#faq')
})

import { retiredPath } from './retired.ts'
import { sections, sitemapNames, sitemapEntry } from './seo-index.ts'

test('old SEO checker links land directly on the localized utility, never a product', () => {
  for (const lang of ['', '/zh']) {
    const current = lang + '/tools/seo-check'
    for (const suffix of ['', '/', '.html']) assert.equal(canonicalHtmlPath(lang + '/seo-check' + suffix), current)
    assert.equal(canonicalHtmlPath(current), current)
    assert.equal(productRedirect(current), null)
    assert.equal(sitemapEntry(current, true, current), true)
  }
  assert.ok(sections.includes('/tools/seo-check'))
})

test('retired pages, templates, and APIs are gone without losing the one published product', () => {
  assert.deepEqual(sitemapNames, ['core', 'products', 'categories'])
  assert.ok(sections.every(path => !retiredPath(path)))
  for (const path of ['/alternatives', '/zh/alternatives/example', '/spotlights/submit', '/en/spotlights.html',
    '/sitemap-alternatives.xml', '/spotlight-template.md', '/guest-post', '/api/spotlights/submit', '/api/comparisons']) {
    assert.equal(retiredPath(path), true, path)
    assert.equal(sitemapEntry(path, true, path), false)
  }
  assert.equal(canonicalHtmlPath('/zh/spotlights/peachchat.html'), '/products/peachchat')
  assert.equal(retiredPath('/products/spotlights'), false)
  assert.equal(retiredPath('/products/peachchat'), false)
})
