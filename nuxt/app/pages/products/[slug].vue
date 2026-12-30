<script setup lang="ts">
import { productShareImage } from '~~/shared/utils/product-share'
import type { SectionTabItem } from '~/utils/directory-ui'
import type { Tool } from '~~/shared/types/catalog'
import { hasChineseCopy } from '~~/shared/utils/catalog'
import { productProfile } from '~~/shared/utils/product-profile'
import { domainLabel } from '~~/shared/utils/billboard-bid'
import { SCHEMA_SITE, faqPageSchema, schemaJson } from '~~/shared/utils/schema'
import { publicOffer } from '~~/shared/utils/seo-index'
import { translatedProducts } from '~~/shared/utils/product-routes'
import { listingDocumentTitle } from '~~/shared/utils/listing-title'
import { outboundRel } from '~~/shared/utils/listing-policy'

const { lang, isZh, pick } = useLang()
const localePath = usePublicPath()
function filterTag(tag: string) {
  return navigateTo(localePath({ path: '/products', query: { tag } }))
}
const route = useRoute()
const t = useDirectoryCopy()

const slug = computed(() => String(route.params.slug || ''))
const overrides = useOverrides()
const { categories: liveCategories, tags: liveTags, collections } = useDirectoryMeta()

/**
 * `useRequestFetch`, not the global `$fetch`: a relative path needs an origin,
 * and under Cloudflare Workers there is no ambient one. `useRequestFetch` binds
 * the call to the incoming request, so it is dispatched internally and carries
 * cookies.
 */
const requestFetch = useRequestFetch()

/**
 * The operator's kill switch, checked before anything else.
 *
 * A pulled listing answers 410 rather than 404. 404 says "never existed", which
 * invites a crawler to keep probing; 410 says "it was here and it is not coming
 * back". It is also checked before the database call, so a hidden page costs
 * nothing to serve.
 */
if (overrides.value.hidden.includes(slug.value)) {
  throw createError({
    statusCode: 410,
    statusMessage: isZh.value ? '这个产品已下架' : 'This listing has been removed',
    fatal: true,
  })
}

type DirectoryPayload = {
  ok: boolean
  tool?: Tool
  related?: Tool[]
  popular?: Tool[]
  sameWeek?: Tool[]
  source?: 'db' | 'catalog' | 'submission'
  reason?: string
  /** The live slug, when the requested one is a retired address. */
  to?: string
}

const { data: payload, error: loadError } = await useAsyncData<DirectoryPayload>(
  () => `tool:${slug.value}`,
  async () => {
    try {
      return await requestFetch<DirectoryPayload>(
        `/api/directory/${encodeURIComponent(slug.value)}`,
      )
    } catch (err) {
      // 404 / 410 are answers, not failures: the endpoint has already decided the
      // listing is gone. Anything else (a D1 blink, a Worker 5xx) must surface as
      // a 500 — answering 404 would tell Google to drop a live page.
      const status = (err as { statusCode?: number })?.statusCode
      if (status === 404) return { ok: false, reason: 'not_found' }
      if (status === 410) return { ok: false, reason: 'removed' }
      throw err
    }
  },
  { watch: [slug] },
)

if (loadError.value) {
  throw createError({
    statusCode: 500,
    statusMessage: isZh.value ? '暂时无法加载这个页面' : 'This page is temporarily unavailable',
    fatal: true,
  })
}

/**
 * A retired address answers 301, not 404.
 *
 * The listing is still here under a new slug — it was deleted and re-added
 * before slugs became stable. Redirecting keeps every existing link working and
 * tells a search engine the page moved rather than that it is gone.
 */
if (payload.value?.reason === 'moved' && payload.value.to) {
  await navigateTo(localePath(`/products/${payload.value.to}`), {
    redirectCode: 301,
    replace: true,
  })
}

if (payload.value && !payload.value.ok) {
  const removed = payload.value.reason === 'removed'
  throw createError({
    statusCode: removed ? 410 : 404,
    statusMessage: removed
      ? isZh.value ? '这个产品已下架' : 'This listing has been removed'
      : isZh.value ? '没有这个产品' : 'No such product',
    fatal: true,
  })
}

const tool = computed(() =>
  payload.value?.tool ? productProfile(localizeTool(payload.value.tool, lang.value)) : null,
)

if (!tool.value) {
  throw createError({
    statusCode: 404,
    statusMessage: isZh.value ? '没有这个产品' : 'No such product',
    fatal: true,
  })
}

const category = computed(() => {
  const hit = categoryBySlug(tool.value!.category, liveCategories.value)
  return hit && hit.count >= 3 ? localizeCategory(hit, lang.value) : undefined
})

/** Curated lists this listing appears in — the source's `tool.collections`. */
const inCollections = computed(() =>
  collections.value
    .filter((collection) => collection.tools.includes(tool.value!.slug))
    .map((collection) => localizeCollection(collection, lang.value)),
)

/** Tag links go back to the listing filter, which is where the source sends them. */
const tagLinks = computed(() =>
  tool.value!.tags.map((name) => ({ slug: slugify(name), name: tagLabel(name, lang.value) }))
    .filter(tag => liveTags.value.some(entry => entry.slug === tag.slug && entry.count >= 3)),
)

/** Same-category listings that are live. Hidden when this product is the only one. */
const related = computed(() => (payload.value?.related ?? []).map(entry => localizeTool(entry, lang.value)))

const domain = computed(() => domainLabel(tool.value!.url))
const pageUrl = computed(() => SCHEMA_SITE + localePath('/products/' + encodeURIComponent(slug.value)))
const shareUrl = computed(() => encodeURIComponent(pageUrl.value))
const sameWeek = computed(() => (payload.value?.sameWeek ?? []).map(entry => localizeTool(entry, lang.value)))
const hasPricing = computed(() =>
  Boolean(tool.value!.detail.pricing?.label || tool.value!.detail.pricing?.url),
)

/* "Popular tools" in the rail — the same open week as the homepage board. */
const topPicks = computed(() => (payload.value?.popular ?? [])
  .filter(entry => !related.value.some(row => row.slug === entry.slug))
  .map(entry => localizeTool(entry, lang.value)))

/**
 * The curated catalogue stores bare filenames under `/assets/img/screenshots`.
 * Operator-written submissions may instead carry an absolute image URL (an
 * operator reviewing a listing cannot deploy a new asset for every screenshot),
 * so an `http(s)` value is used as-is. Nothing else is rewritten — the gallery
 * receives either a local asset path or a real URL.
 */
const shots = computed(() =>
  tool.value!.shots.map((name) =>
    /^https?:\/\//i.test(name) ? name : `/assets/img/screenshots/${name}`,
  ),
)

const sectionTabs = computed<SectionTabItem[]>(() => {
  const detail = tool.value!.detail
  const tabs: SectionTabItem[] = []
  if (tool.value!.long) tabs.push({ id: 'what-is', label: t('directory.detail.tab_overview') })
  if (detail.features.length) tabs.push({ id: 'features', label: t('directory.detail.tab_features') })
  if (detail.how_to_use.length) tabs.push({ id: 'how-to-use', label: t('directory.detail.tab_how_to_use') })
  if (detail.use_cases.length) tabs.push({ id: 'use-cases', label: t('directory.detail.tab_use_cases') })
  if (detail.pros.length || detail.cons.length) tabs.push({ id: 'pros-cons', label: t('directory.detail.tab_pros_cons') })
  if (hasPricing.value) tabs.push({ id: 'pricing', label: pick('定价', 'Pricing') })
  tabs.push({ id: 'faq', label: t('directory.detail.tab_faq') })
  if (related.value.length) tabs.push({ id: 'related', label: pick('同类产品', 'Related') })
  return tabs
})

const questions = computed(() => {
  const { name, detail, makerName } = tool.value!
  if (detail.faqs.length) return detail.faqs
  const items = []
  if (domain.value) items.push({
    q: pick(name + ' 的官网是哪个？', 'Where can I find ' + name + '?'),
    a: pick('收录的官网域名是 ' + domain.value + '。点击页面顶部的「访问官网」即可前往。',
      'Use the Visit website button to open ' + domain.value + ', the site listed for ' + name + '.'),
  })
  if (makerName) items.push({
    q: pick(name + ' 由谁开发？', 'Who makes ' + name + '?'),
    a: pick('产品资料中列出的开发者为 ' + makerName + '。', 'The listed maker is ' + makerName + '.'),
  })
  if (detail.pricing?.label) items.push({
    q: pick(name + ' 如何收费？', 'How much does ' + name + ' cost?'),
    a: detail.pricing.label,
  })
  return items
})

const description = computed(() => {
  const product = tool.value!
  const copy = product.detail.overview || product.short || product.long
  const text = [product.name, copy, category.value?.name].filter(Boolean).join(' · ')
  return text.length <= 165 ? text : text.slice(0, 164).replace(/\s+\S*$/, '') + '…'
})
const { canonical: canonicalPath } = useSeo({
  title: computed(() => {
    const product = tool.value!
    if (product.slug === 'sugarcube')
      return pick('SugarCube AI – AI 图片与短视频生成器', 'SugarCube AI – Image & Short Video Generator') + ' | DirTool'
    if (product.slug === 'pixpin')
      return pick('PixPin – Windows 与 Mac 截图、OCR 和录屏工具', 'PixPin – Screenshots, OCR & Recording for Windows and Mac') + ' | DirTool'
    return listingDocumentTitle(product.name, product.short, 50) + ' | DirTool'
  }),
  description,
  type: 'article',
  image: () => productShareImage('products', slug.value) || tool.value?.logo,
  // Advertise only a reviewed translation that still matches the publisher.
  zhTwin: computed(() => Boolean(tool.value && translatedProducts.has(tool.value.slug) && hasChineseCopy(tool.value))),
})

useHead({
  script: [
    {
      type: 'application/ld+json',
      innerHTML: computed(() => schemaJson(faqPageSchema(questions.value.map(({ q, a }) => ({ question: q, answer: a }))))),
    },
    {
      type: 'application/ld+json',
      innerHTML: computed(() =>
        schemaJson({
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: tool.value!.name,
          description: description.value,
          '@id': `${canonicalPath.value}#software`,
          url: canonicalPath.value,
          sameAs: tool.value!.url,
          ...(shots.value.length ? { screenshot: shots.value.map(src => new URL(src, 'https://dirtool.com').href) } : {}),
          applicationCategory: category.value?.name || 'Software',
          operatingSystem: 'Web',
          ...publicOffer(tool.value!.detail.pricing?.label, tool.value!.detail.pricing?.url),
          ...(tool.value!.makerName ? { creator: { '@type': 'Thing', name: tool.value!.makerName } } : {}),
          ...(tool.value!.detail.features.length
            ? { featureList: tool.value!.detail.features.map(row => row.title || row.desc) } : {}),
          // No `aggregateRating`. The site collects upvotes, not star ratings, and
          // inventing a 4.6 would be fabricated review markup — Google treats that
          // as spam and it can earn a manual action.
        }),
      ),
    },
    {
      type: 'application/ld+json',
      innerHTML: computed(() =>
        schemaJson({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: t('directory.tools'),
              item: `https://dirtool.com${isZh.value ? '/zh' : ''}/products`,
            },
            ...(category.value
              ? [
                  {
                    '@type': 'ListItem',
                    position: 2,
                    name: category.value.name,
                    item: `https://dirtool.com${isZh.value ? '/zh' : ''}/categories/${category.value.slug}`,
                  },
                ]
              : []),
            {
              '@type': 'ListItem',
              position: category.value ? 3 : 2,
              name: tool.value!.name,
              item: canonicalPath.value,
            },
          ],
        }),
      ),
    },
  ],
})
</script>


<template>
  <div v-if="tool" class="product-profile">
    <nav class="profile-path" :aria-label="pick('面包屑', 'Breadcrumb')">
      <NuxtLink :to="localePath('/products')">{{ pick('产品目录', 'Products') }}</NuxtLink>
      <template v-if="category">
        <Icon name="chevron-right" :size="13" />
        <NuxtLink :to="localePath('/categories/' + category.slug)">{{ category.name }}</NuxtLink>
      </template>
      <Icon name="chevron-right" :size="13" />
      <span aria-current="page">{{ tool.name }}</span>
    </nav>
    <div class="profile-columns">
      <article class="profile-sheet">
        <header class="profile-hero">
          <div class="profile-identity">
            <div class="profile-logo"><ToolLogo :logo="tool.logo" :name="tool.name" :size="68" decorative /></div>
            <div class="profile-name">
              <h1>{{ tool.name }}</h1>
              <span v-if="tool.is_paid" class="profile-promotion"><PaidCrown />{{ pick('付费推广', 'Promoted') }}</span>
              <span v-else-if="tool.is_featured" class="profile-promotion"><Icon name="sparkles" :size="14" />{{ t('directory.featured') }}</span>
            </div>
            <p v-if="tool.short" class="profile-tagline">{{ tool.short }}</p>
            <div class="profile-vote">
              <VoteButton :key="tool.slug" :slug="tool.slug" :votes="tool.votes_week" />
              <span>{{ pick('本周投票', 'Upvote') }}</span>
            </div>
            <div class="profile-links">
              <span v-if="domain"><Icon name="globe" :size="14" />{{ domain }}</span>
              <NuxtLink v-if="category && category.count >= 3" :to="localePath('/categories/' + category.slug)">
                <Icon name="shapes" :size="13" />{{ category.name }}
              </NuxtLink>
              <button type="button" v-for="tag in tagLinks" :key="tag.slug"
                @click="filterTag(tag.slug)">{{ tag.name }}</button>
            </div>
          </div>
          <div class="profile-actions">
            <a v-if="tool.url" class="visit-site" :data-product-click="slug" :href="withDirectoryUtm(tool.url)" target="_blank"
              :rel="outboundRel(tool.follow, tool.is_paid)">
              {{ t('directory.visit_website') }} <Icon name="arrow-up-right" :size="17" />
            </a>
            <div class="share-links" role="group" :aria-label="pick('分享产品', 'Share product')">
              <a :href="'https://twitter.com/intent/tweet?url=' + shareUrl + '&text=' + encodeURIComponent(tool.name)"
                :aria-label="pick('分享到 X', 'Share on X')" target="_blank" rel="nofollow noopener noreferrer">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M2 2h6.3l5 6.8L19.3 2h2.3l-7.2 8.2L22 22h-6.2L10 14 3 22H.7L9 12.5Zm3.3 1.6L16.6 20.4h2.2L7.4 3.6Z"/>
                </svg>
              </a>
              <a :href="'https://www.linkedin.com/sharing/share-offsite/?url=' + shareUrl"
                :aria-label="pick('分享到 LinkedIn', 'Share on LinkedIn')" target="_blank" rel="nofollow noopener noreferrer">
                <b aria-hidden="true">in</b>
              </a>
              <DirectoryCopyAction :key="pageUrl" icon="link" :label="pick('复制链接', 'Copy link')" :value="pageUrl" />
            </div>
          </div>
          <div v-if="inCollections.length" class="profile-collections">
            {{ t('directory.collections.in_collections') }} · {{ inCollections.map(item => item.name).join(' · ') }}
          </div>
        </header>

        <div v-if="shots.length" class="src-page profile-shots">
          <DirectoryScreenshotGallery :key="tool.slug" :tool-name="tool.name" :screenshots="shots" />
        </div>
        <DirectoryStickySectionNav :tabs="sectionTabs" />
        <div class="profile-content">
          <DirectoryToolDetailSections :tool-name="tool.name" :overview="tool.long" :detail="tool.detail" />
          <section v-if="questions.length" id="faq">
            <h2>{{ t('directory.detail.faq_title', { name: tool.name }) }}</h2>
            <details v-for="faq in questions" :key="tool.slug + faq.q">
              <summary>{{ faq.q }}<Icon name="chevron-down" :size="16" /></summary>
              <p>{{ faq.a }}</p>
            </details>
          </section>
          <section v-if="related.length" id="related">
            <div class="section-heading">
              <h2>{{ pick('同类产品', 'Related products') }}</h2>
              <NuxtLink v-if="category && category.count >= 3" :to="localePath('/categories/' + category.slug)">
                {{ t('directory.view_all') }} <Icon name="arrow-right" :size="14" />
              </NuxtLink>
            </div>
            <div class="related-products">
              <NuxtLink v-for="item in related" :key="item.slug" :to="localePath('/products/' + item.slug)">
                <span class="related-logo"><ToolLogo :logo="item.logo" :name="item.name" :size="40" lazy decorative /></span>
                <div><h3>{{ item.name }}</h3><p>{{ item.short }}</p></div>
                <Icon name="arrow-right" :size="16" />
              </NuxtLink>
            </div>
          </section>
          <footer id="checked" class="profile-foot">
            <p v-if="tool.detail.reviewed_on">{{ pick('官网资料核对日期', 'Publisher information checked') }} <time :datetime="tool.detail.reviewed_on">{{ tool.detail.reviewed_on }}</time></p>
            <p v-else>{{ pick('内容来自产品发布者。', 'Information provided by the publisher.') }}</p>
            <a :href="'/products/' + slug + '.md'"><Icon name="file-text" :size="14" /> Markdown</a>
          </footer>
        </div>
      </article>
      <DirectoryToolDetailSidebar :key="slug" :tool="tool" :page-url="pageUrl" :same-week="sameWeek" :top-picks="topPicks" />
    </div>
  </div>
</template>

<style scoped>
/* The browser and Nuxt both restore deep links. Avoid animating two
   simultaneous jumps. Tab clicks still respect the user's motion setting. */
:global(html:has(.product-profile)) { scroll-behavior: auto; }
.product-profile {
  --gutter: clamp(20px, 3vw, 34px);
  --profile-accent: var(--accent-foreground);
  max-width: 1216px;
  margin: auto;
  padding: 0 26px 56px;
  overflow-wrap: anywhere;
}
:global(html:not(.dark) .product-profile) {
  --muted: #f6f6f7; --border: #e5e5e8; --foreground: #151518;
  --muted-foreground: #60616b; --profile-accent: #ae450c;
  color: var(--foreground);
}
.profile-path,.profile-actions,.share-links,.profile-name,.profile-promotion,.profile-links,
.profile-links > *,.profile-foot,.profile-foot a,.profile-content :deep(.section-heading),
.profile-content :deep(.section-heading a),summary,.related-products a {
  display: flex; align-items: center; gap: 8px;
}
.profile-path { height: 62px; color: var(--muted-foreground); font-size: 13px; }
.profile-path a { flex-shrink: 0; }
.profile-path span { color: var(--foreground); font-weight: 550; }
.profile-path span,.related-products h3 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.profile-columns { display: grid; grid-template-columns: minmax(0,1fr) 304px; gap: 24px; }
.profile-sheet { min-width: 0; border-radius: 20px; border: 1px solid var(--border); background: var(--card); box-shadow: 0 3px 9px #24140904; }
.profile-hero { padding: var(--gutter) var(--gutter) 24px; position: relative; isolation: isolate; }
.profile-hero::before,.profile-hero::after { content: ''; position: absolute; inset: 0; border-radius: 20px 20px 0 0; z-index: -1; }
.profile-hero::before { background: radial-gradient(ellipse at 92% -25%, #ffb45730, transparent 65%); }
.profile-hero::after { background: radial-gradient(#e99d684f .9px, transparent 1px) 0 0/13px 13px; mask-image: radial-gradient(ellipse at top right, black, transparent 63%); }
.profile-identity { display: grid; grid-template-columns: auto minmax(0,1fr) auto; column-gap: 20px; row-gap: 6px; align-items: start; }
.profile-logo,.related-logo { display: grid; place-items: center; border: 1px solid var(--border); background: var(--card); overflow: hidden; }
.profile-logo { grid-row: 1 / 4; width: 80px; height: 80px; border-radius: 19px; box-shadow: 0 5px 14px #1616160b,0 2px 3px #16161607; padding: 7px; }
.profile-logo :deep(img),.related-logo :deep(img) { width: 100%; height: 100%; object-fit: contain; border-radius: 10px; }
.profile-name { flex-wrap: wrap; gap: 4px 12px; }
h1 { font-size: clamp(28px,3vw,36px); letter-spacing: -.045em; line-height: 1.15; font-weight: 730; }
.profile-promotion { gap: 4px; font-size: 12px; line-height: 21px; padding: 1px 8px; border-radius: 7px; font-weight: 600; color: #884704; border: 1px solid #ffe1a1; background: #fff6dc; }
.profile-promotion .paid-crown { width: 17px; height: 15px; }
.profile-tagline,.profile-links { grid-column: 2; }
.profile-tagline { font-size: 17px; line-height: 1.5; color: color-mix(in srgb, var(--foreground) 68%,var(--muted-foreground)); text-wrap: pretty; }
.profile-links { font-size: 13px; flex-wrap: wrap; gap: 6px; margin-top: 6px; line-height: 1.45; }
.profile-links > * { gap: 5px; }
.profile-links span { margin-right: 5px; }
.profile-links :is(a,button) { cursor: pointer; background: var(--muted); padding: 4px 8px; border-radius: 7px; font-size: 12px; }
.profile-vote { grid-area: 1 / 3 / 4 / 4; position: relative; }
.profile-vote :deep(.vote) {
  flex-direction: column; gap: 2px; height: auto; min-width: 72px; cursor: pointer;
  padding: 9px 10px 26px; background: var(--card); color: var(--foreground); border-radius: 14px;
  font-size: 18px; font-weight: 680; line-height: 1.15; border: 1px solid var(--border); box-shadow: 0 2px 5px #17172509;
}
.profile-vote :deep(.vote:hover),.profile-vote :deep(.is-voted) { background: var(--accent); border-color: var(--primary); color: var(--profile-accent); }
.profile-vote :deep(svg) { width: 18px; height: 18px; }
.profile-vote > span { position: absolute; z-index: 2; inset: auto 0 8px; text-align: center; pointer-events: none; font-size: 11px; color: var(--muted-foreground); }
.profile-actions { margin-top: 26px; justify-content: space-between; flex-wrap: wrap; }
.profile-actions a,.share-links :deep(button) {
  display: inline-flex; align-items: center; justify-content: center; border-radius: 10px;
  min-height: 40px; min-width: 40px; gap: 7px; font-size: 13px; font-weight: 580; cursor: pointer;
  background: var(--card); border: 1px solid var(--border); transition: background .15s;
}
.profile-actions .visit-site { background: var(--action); color: var(--action-foreground); border: 0; padding: 0 22px; font-size: 15px; min-height: 44px; }
.profile-actions .visit-site:hover { background: var(--action-hover); }
.share-links { flex-wrap: wrap; }
.share-links b { font: bold 16px Arial,sans-serif; letter-spacing: -.04em; }
.share-links :deep(button) { padding: 0 13px; }
.share-links > :hover { background: var(--muted); }
.profile-collections { margin-top: 16px; font-size: 13px; color: var(--muted-foreground); }
.profile-shots { padding-inline: var(--gutter); }
.profile-content { padding-inline: var(--gutter); }
.profile-content :deep(section) { padding: 28px 0; scroll-margin-top: 32px; }
.profile-content :deep(section + section),.profile-foot { border-top: 1px solid var(--border); }
.profile-content :deep(h2) { font-size: 21px; font-weight: 680; line-height: 1.35; letter-spacing: -.03em; }
.profile-content :deep(h2 + *:not(a)) { margin-top: 14px; }
.profile-content :deep(.section-heading) { justify-content: space-between; flex-wrap: wrap; margin: 0 0 14px; }
.profile-content :deep(.section-heading a),.profile-foot a { font-weight: 550; color: var(--profile-accent); font-size: 13px; gap: 4px; }
.profile-path a:hover,.profile-links :is(a,button):hover,.related-products a:hover { color: var(--profile-accent); }
.profile-content :deep(.section-heading a:hover),.profile-foot a:hover { text-decoration: underline; }
details + details { border-top: 1px solid var(--border); }
summary { font-size: 15px; font-weight: 570; justify-content: space-between; padding: 15px 0; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary .ic, .related-products .ic { flex-shrink: 0; color: var(--muted-foreground); }
details[open] .ic { transform: rotate(180deg); }
details p { font-size: 15px; line-height: 1.75; padding-bottom: 16px; white-space: pre-line; color: var(--muted-foreground); }
.related-products { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
.related-products a { gap: 12px; padding: 15px; border: 1px dashed var(--border); border-radius: 12px; }
.related-products a:hover { background: var(--muted); }
.related-logo { width: 42px; height: 42px; border-radius: 11px; flex-shrink: 0; }
.related-products a > div { min-width: 0; flex: 1; }
.related-products h3 { font-size: 15px; font-weight: 640; }
.related-products p { margin-top: 3px; font-size: 13px; line-height: 1.5; color: var(--muted-foreground); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.profile-foot { padding-block: 22px; justify-content: space-between; gap: 15px; font-size: 12px; line-height: 1.65; color: var(--muted-foreground); }
/* Leave the full navigation in the drawer when the desktop links collide with search. */
@media (min-width: 900px) and (max-width: 1359px) {
  :global(.shell--topnav:has(.product-profile) .topbar__nav) { display: none; }
}
@media (max-width: 480px) {
  :global(.shell--topnav:has(.product-profile) .topbar__search-wrap) { flex: 0 0 32px; }
  :global(.shell--topnav:has(.product-profile) .search-trigger) { padding: 0; justify-content: center; }
  :global(.shell--topnav:has(.product-profile) .search-trigger span) { display: none; }
}
@media (max-width: 370px) {
  :global(.shell--topnav:has(.product-profile) .topbar__inner) { gap: 4px; padding-inline: 8px; }
  :global(.shell--topnav:has(.product-profile) .topbar__actions .btn) { padding-inline: 6px; }
  :global(.shell--topnav:has(.product-profile) .topbar__submit svg) { display: none; }
}
@media (max-width: 959px) {
  .product-profile { max-width: 834px; }
  .profile-columns { grid-template-columns: minmax(0,1fr); }
}
@media (max-width: 680px) {
  .product-profile { padding: 0 12px 36px; --gutter: 18px; }
  .profile-path { height: 50px; padding-inline: 3px; gap: 6px; }
  .profile-hero { padding-bottom: 18px; }
  .profile-identity { column-gap: 12px; row-gap: 12px; }
  .profile-logo { grid-row: 1; width: 54px; height: 54px; border-radius: 14px; padding: 4px; }
  .profile-name { align-self: center; }
  h1 { font-size: clamp(21px,6.5vw,27px); letter-spacing: -.035em; }
  .profile-promotion { padding: 0 5px; font-size: 10px; line-height: 18px; }
  .profile-tagline,.profile-links { grid-column: 1 / -1; margin: 0; }
  .profile-tagline { font-size: 16px; }
  .profile-vote { grid-area: 1 / 3; }
  .profile-vote :deep(.vote) { flex-direction: row; gap: 3px; min-width: 56px; padding: 8px 5px 23px; font-size: 16px; }
  .profile-vote > span { font-size: 10px; bottom: 5px; }
  .profile-actions { margin-top: 18px; gap: 8px; }
  .share-links { gap: 6px; }
  .share-links :deep(button),.share-links a { min-width: 36px; min-height: 40px; }
  .share-links :deep(button) { padding: 0 9px; }
  .profile-actions .visit-site { flex: 1; min-height: 42px; padding: 0 9px; font-size: 14px; }
  .related-products { grid-template-columns: minmax(0,1fr); }
  .profile-content :deep(section) { padding: 22px 0; }
  .profile-content :deep(h2) { font-size: 19px; }
  .profile-foot { flex-wrap: wrap; }
}
@media (max-width: 380px) {
  .profile-actions .visit-site { flex-basis: 100%; }
  .share-links { width: 100%; }
  .share-links :deep(button) { flex: 1; }
}
</style>
