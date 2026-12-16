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
