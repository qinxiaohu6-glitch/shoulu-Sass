<script setup lang="ts">
/**
 * /products/:slug — product detail. /tools/:slug (except dr-checker) redirects here.
 *
 * Two columns: the tool itself on the left (header, outbound button, metadata,
 * tags, collections, screenshot gallery, sticky section nav, long-form sections)
 * and a sticky rail on the right (sponsor slot + popular tools), then "More in
 * {category}" underneath.
 *
 * Data loading is unchanged from this build's earlier version — `/api/directory/:slug`
 * answers from D1 when an operator has edited the listing, from the catalogue
 * otherwise, and from `submission` for community entries; a pulled listing is 410,
 * a missing one 404. Only the presentation is the source's.
 *
 * Mapping, source → here:
 *
 *   `iconUrl`        `logo`            (resolved by `ToolLogo`)
 *   `tagline`        `short`
 *   `introduction`   `long`
 *   `howToUse`       `detail.how_to_use` (already an array)
 *   `features`       `detail.features`   (`desc`, not `description`)
 *   `useCases`       `detail.use_cases`
 *   `pros`/`cons`    `detail.pros` / `detail.cons`
 *   `faqs`           `detail.faqs`       (`q`/`a`, not `question`/`answer`)
 *   `screenshots`    `shots`             (bare names under `assets/img/screenshots`)
 *   `categoryName`   resolved from the live category list by slug
 *   `authorName`     `makerName`
 *   `publishedAt`    `created_at`
 *   `related`        same-category tools, in directory order
 *
 * The source also renders a preview banner for unpublished submissions
 * (`?preview=1`). This build has no preview endpoint — the submission's own page
 * lives in Settings → My submissions — so the banner is not ported.
 */
import type { SectionTabItem } from '~/utils/directory-ui'
import type { Tool } from '~~/shared/types/catalog'
import { sortWeeklyPlacement } from '~~/shared/utils/board-listing'
import { hasChineseCopy } from '~~/shared/utils/catalog'
import { CHECKED_BLOCK, FEATURES_EMPTY, PRICING_EMPTY, RELATED_HEADING } from '~~/shared/utils/batch2'
import { listingDocumentTitle } from '~~/shared/utils/listing-title'
import { outboundRel } from '~~/shared/utils/listing-policy'

const { lang, isZh, pick } = useLang()
const localePath = useLocalePath()
const route = useRoute()
const t = useDirectoryCopy()

const slug = computed(() => String(route.params.slug || ''))
const overrides = useOverrides()
const submitted = await useSubmittedTools()
const { categories: liveCategories, collections } = useDirectoryMeta()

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
  payload.value?.tool ? localizeTool(payload.value.tool, lang.value) : null,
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
  return hit ? localizeCategory(hit, lang.value) : undefined
})

/** Curated lists this listing appears in — the source's `tool.collections`. */
const inCollections = computed(() =>
  collections.value
    .filter((collection) => collection.tools.includes(tool.value!.slug))
    .map((collection) => localizeCollection(collection, lang.value)),
)

/** Tag links go back to the listing filter, which is where the source sends them. */
const tagLinks = computed(() =>
  tool.value!.tags.map((name) => ({ slug: slugify(name), name: tagLabel(name, lang.value) })),
)

/** Same-category listings that are live. Hidden when this product is the only one. */
const related = computed(() =>
  mergeDirectory(
    orderedTools(lang.value, overrides.value),
    submitted.value,
    overrides.value,
  )
    .filter((entry) => entry.slug !== tool.value!.slug && entry.category === tool.value!.category)
    .slice(0, 6),
)

const hasFeatures = computed(() => tool.value!.detail.features.length > 0)
const hasPricing = computed(() =>
  Boolean(tool.value!.detail.pricing?.label || tool.value!.detail.pricing?.url),
)

/* "Popular tools" in the rail — the same open week as the homepage board. */
const boardData = await useBoardData()
const topPicks = computed(() => {
  const directory = mergeDirectory(orderedTools(lang.value, overrides.value), submitted.value, overrides.value)
  const bySlug = new Map(directory.map((entry) => [entry.slug, entry]))
  const ranked = (boardData.value.current?.ranking ?? []).filter((row) => row.votes > 0)
  const rows = ranked
    .map((row) => {
      const entry = bySlug.get(row.slug)
      return entry ? { entry, votes: Number(row.votes) || 0, priorRank: row.rank } : null
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .filter((row) => row.entry.slug !== tool.value!.slug)
  return sortWeeklyPlacement(rows, (row) => ({
    slug: row.entry.slug,
    paid: Boolean(row.entry.is_paid),
    votes: row.votes,
    priorRank: row.priorRank,
  }))
    .slice(0, 5)
    .map((row) => row.entry)
})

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

const listedOn = computed(() => tool.value!.created_at.slice(0, 10))

/** The section nav is built from what actually rendered, never from a fixed list. */
const sectionTabs = computed<SectionTabItem[]>(() => {
  const detail = tool.value!.detail
  const tabs: SectionTabItem[] = []
  if (tool.value!.long) tabs.push({ id: 'what-is', label: t('directory.detail.tab_overview') })
  if (detail.how_to_use.length)
    tabs.push({ id: 'how-to-use', label: t('directory.detail.tab_how_to_use') })
  tabs.push({ id: 'features', label: t('directory.detail.tab_features') })
  tabs.push({ id: 'pricing', label: pick('定价', 'Pricing') })
  if (related.value.length) tabs.push({ id: 'related', label: pick('同类', 'Related') })
  if (detail.use_cases.length)
    tabs.push({ id: 'use-cases', label: t('directory.detail.tab_use_cases') })
  if (detail.pros.length || detail.cons.length)
    tabs.push({ id: 'pros-cons', label: t('directory.detail.tab_pros_cons') })
  if (detail.faqs.length) tabs.push({ id: 'faq', label: t('directory.detail.tab_faq') })
  return tabs
})

const openFaq = ref<number | null>(null)

const canonicalPath = computed(
  () => `https://dirtool.com${isZh.value ? '/zh' : ''}/products/${slug.value}`,
)

useSeo({
  // Name and one-liner, nothing else: the section names this used to append
  // described the page's own table of contents and pushed the description past
  // the point where a result is cut. See shared/utils/listing-title.ts.
  title: computed(() => listingDocumentTitle(tool.value!.name, tool.value!.short)),
  description: computed(() => tool.value!.short),
  type: 'article',
  /**
   * A community submission ships with its Chinese copy set to the English text,
   * so `/zh/products/<slug>` is the same document under a translated header.
   * It keeps working for a Chinese reader — and stops claiming to be a Chinese
   * page, which is what put 79 near-duplicate URLs in the index.
   */
  zhTwin: computed(() => Boolean(tool.value && hasChineseCopy(tool.value))),
})

useHead({
  script: [
    {
      type: 'application/ld+json',
      innerHTML: computed(() =>
        JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: tool.value!.name,
          description: tool.value!.short,
          url: tool.value!.url,
          applicationCategory: category.value?.name,
          operatingSystem: 'Web',
          // No `aggregateRating`. The site collects upvotes, not star ratings, and
          // inventing a 4.6 would be fabricated review markup — Google treats that
          // as spam and it can earn a manual action.
        }),
      ),
    },
    {
      type: 'application/ld+json',
      innerHTML: computed(() =>
        JSON.stringify({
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
  <div v-if="tool" class="src-page mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <nav
      :aria-label="pick('面包屑', 'breadcrumb')"
      class="mb-6 flex items-center gap-1.5 text-sm text-muted-foreground"
    >
      <NuxtLink :to="localePath('/')" class="shrink-0 transition-colors hover:text-foreground">
        {{ t('directory.discover') }}
      </NuxtLink>
      <Icon name="chevron-right" :size="14" class="shrink-0 opacity-50" />
      <NuxtLink :to="localePath('/products')" class="shrink-0 transition-colors hover:text-foreground">
        {{ t('directory.tools') }}
      </NuxtLink>
      <Icon name="chevron-right" :size="14" class="shrink-0 opacity-50" />
      <span class="min-w-0 truncate font-medium text-foreground">{{ tool.name }}</span>
    </nav>

    <div class="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div class="min-w-0">
        <header class="mb-6 flex items-start gap-4">
          <div
            class="size-16 shrink-0 overflow-hidden rounded-md border border-border/60 bg-card"
          >
            <ToolLogo :logo="tool.logo" :name="tool.name" :size="64" />
          </div>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="min-w-0 text-2xl font-bold tracking-tight sm:text-3xl">
                {{ tool.name }}
              </h1>
              <span
                v-if="tool.is_featured"
                class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-600"
              >
                <Icon name="sparkles" :size="14" />
                {{ t('directory.featured') }}
              </span>
            </div>
            <p v-if="tool.short" class="mt-1.5 text-base text-muted-foreground">
              {{ tool.short }}
            </p>
          </div>
        </header>

        <div v-if="tool.url" class="mb-6 flex flex-wrap items-center gap-2">
          <!-- Paid listings were sold a dofollow link. Unpaid listings are
               nofollow unless the owner stored `follow`. Catalogue rows omit
               `follow` and keep the attribute `is_paid` already implied. -->
          <a
            :href="withDirectoryUtm(tool.url)"
            target="_blank"
            :rel="outboundRel(tool.follow, tool.is_paid)"
            class="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/80"
          >
            {{ t('directory.visit_website') }}
            <Icon name="arrow-up-right" :size="14" />
          </a>
        </div>
        <p class="mb-6">
          <a class="text-sm underline" :href="`/products/${slug}.md`">Markdown</a>
        </p>

        <div class="mb-8 space-y-4">
          <dl class="flex flex-wrap gap-x-6 gap-y-2">
            <div v-if="category" class="flex min-w-0 items-center gap-1.5" :title="t('directory.detail.category')">
              <dt class="shrink-0 text-muted-foreground">
                <Icon name="shapes" :size="16" />
                <span class="sr-only">{{ t('directory.detail.category') }}</span>
              </dt>
              <dd class="truncate text-sm font-medium">
                <NuxtLink
                  :to="localePath({ path: '/products', query: { category: category.slug } })"
                  class="transition-colors hover:text-primary"
                >
                  {{ category.name }}
                </NuxtLink>
              </dd>
            </div>

            <div v-if="tool.makerName" class="flex min-w-0 items-center gap-1.5" :title="t('directory.detail.maker')">
              <dt class="shrink-0 text-muted-foreground">
                <Icon name="user" :size="16" />
                <span class="sr-only">{{ t('directory.detail.maker') }}</span>
              </dt>
              <dd class="truncate text-sm font-medium">
                {{ tool.makerName }}
              </dd>
            </div>

            <div class="flex min-w-0 items-center gap-1.5" :title="t('directory.detail.listed_on')">
              <dt class="shrink-0 text-muted-foreground">
                <Icon name="calendar" :size="16" />
                <span class="sr-only">{{ t('directory.detail.listed_on') }}</span>
              </dt>
              <dd class="truncate text-sm font-medium">
                <time :datetime="listedOn">{{ listedOn }}</time>
              </dd>
            </div>
          </dl>

          <div v-if="tagLinks.length" class="flex flex-wrap gap-2">
            <NuxtLink
              v-for="tag in tagLinks"
              :key="tag.slug"
              :to="localePath({ path: '/products', query: { tag: tag.slug } })"
              class="inline-flex h-8 items-center rounded-full bg-secondary px-3.5 text-sm font-medium text-secondary-foreground transition hover:bg-primary/10 hover:text-primary"
            >
              #{{ tag.name }}
            </NuxtLink>
          </div>

          <div v-if="inCollections.length" class="space-y-2">
            <p class="text-xs font-medium tracking-wide uppercase text-muted-foreground">
              {{ t('directory.collections.in_collections') }}
            </p>
            <div class="flex flex-wrap gap-2">
              <span
                v-for="collection in inCollections"
                :key="collection.slug"
                class="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm font-medium"
              >
                {{ collection.name }}
              </span>
            </div>
          </div>
        </div>

        <DirectoryScreenshotGallery :tool-name="tool.name" :screenshots="shots" />

        <DirectoryStickySectionNav :tabs="sectionTabs" />

        <DirectoryToolDetailSections
          v-model:open-faq="openFaq"
          :tool-name="tool.name"
          :overview="tool.long"
          :how-to-use="tool.detail.how_to_use"
          :features="tool.detail.features"
          :use-cases="tool.detail.use_cases"
          :pros="tool.detail.pros"
          :cons="tool.detail.cons"
          :faqs="tool.detail.faqs"
        />

        <section v-if="!hasFeatures" id="features" class="doc-section">
          <h2>{{ pick('功能', 'Features') }}</h2>
          <p>{{ pick('这条收录没有功能部分。', FEATURES_EMPTY) }}</p>
        </section>

        <section id="pricing" class="doc-section">
          <h2>{{ pick('定价', 'Pricing') }}</h2>
          <p v-if="hasPricing">
            <span v-if="tool.detail.pricing?.label">{{ tool.detail.pricing.label }}</span>
            <a
              v-if="tool.detail.pricing?.url"
              :href="tool.detail.pricing.url"
              rel="nofollow noopener"
              target="_blank"
            >{{ tool.detail.pricing.url }}</a>
          </p>
          <p v-else>{{ pick('这条收录没有定价部分。', PRICING_EMPTY) }}</p>
        </section>

        <section id="checked" class="doc-section">
          <h2>{{ pick('本页核对了什么', 'What this page checked') }}</h2>
          <p>
            {{
              pick(
                '本页核对了提交者提供的公开名称、简短说明、分类、创客和链接。没有核对收入、排名、流量或 DR。这不是编辑背书。',
                CHECKED_BLOCK,
              )
            }}
          </p>
        </section>
      </div>

      <DirectoryToolDetailSidebar :top-picks="topPicks" />
    </div>

    <section v-if="related.length" id="related" class="mt-12">
      <div class="flex items-baseline justify-between gap-4 pb-3">
        <h2 class="text-lg font-semibold tracking-tight">
          {{ pick('这一分类里的其他收录', RELATED_HEADING) }}
        </h2>
        <NuxtLink
          v-if="category"
          :to="localePath({ path: '/products', query: { category: category.slug } })"
          class="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-muted-foreground transition hover:text-foreground"
        >
          <span>{{ t('directory.view_all') }}</span>
          <Icon name="arrow-right" :size="14" />
        </NuxtLink>
      </div>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <DirectoryToolCard v-for="item in related" :key="item.slug" :tool="item" />
      </div>
    </section>
  </div>
</template>
