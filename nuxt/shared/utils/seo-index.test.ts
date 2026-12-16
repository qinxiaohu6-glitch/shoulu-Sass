import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sitemapEntry, substantive, publicOffer } from './seo-index.ts'

test('map accepts only canonical indexable public paths', () => {
  for (const p of ['/en/products','/tools/example','/products?a=1','/products/','/auth','/makers/me','/Products','//site','/zh/products/test']) {
    assert.equal(sitemapEntry(p,true,p),false,p)
  }
  assert.equal(sitemapEntry('/products',true,'/'),false)
  assert.equal(sitemapEntry('/products',false,'/products'),false)
  for (const p of ['/','/zh','/products/test','/zh/products/unionuser']) assert.equal(sitemapEntry(p,true,p),true,p)
})
test('no invented price, no unknown currency guesses, no thin shells',()=>{
  for (const price of ['Free trial','Free (trial)','Free (first month)','Paid','Contact us','$6.99','']) assert.deepEqual(publicOffer(price),{})
  assert.equal(publicOffer('USD 6.99/month').offers?.price,6.99)
  assert.equal(publicOffer('Free plan').offers?.price,0)
  assert.equal(substantive('hello',''),false)
  assert.equal(substantive('hello','word '.repeat(60)),true)
})
import { sharedSubjects, subjectWords } from './product-similarity.ts'
test('alternatives favor the concrete task when tags are missing', () => {
  const a = subjectWords('Remove noise from voice recordings online')
  assert.ok(sharedSubjects(a, [], subjectWords('Clean background noise in voice recordings'), []) >
    sharedSubjects(a, [], subjectWords('Online music generator'), []))
  assert.equal(sharedSubjects([], ['audio'], [], ['Audio']), 3)
})
