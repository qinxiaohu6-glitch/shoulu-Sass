<script setup lang="ts">
/**
 * /alternatives — the launch-platform comparison page.
 *
 * Ported from the competitor's /alternatives structure: a short intro, a
 * platform comparison table, a multi-site launch plan, an FAQ and a CTA. The
 * comparison is editorial and neutral — every external platform keeps its own
 * name and link. Our own column states only what the site actually does
 * (weekly UTC board, Free + Boost, permanent page); we do not promise
 * traffic, votes or search rank on any platform.
 */
import { breadcrumbSchema, faqPageSchema, itemListSchema, schemaJson } from '~~/shared/utils/schema'
import { LAUNCH_PLATFORMS } from '~~/shared/content/launch-platforms'

const { pick, isZh } = useLang()
const localePath = useLocalePath()
const { data: comparisons } = await useFetch('/api/comparisons')

type Row = {
  /** Empty for this site's own row; the segment under /alternatives/ otherwise. */
  slug: string
  name: string
  rhythm: { zh: string; en: string }
  best: { zh: string; en: string }
}

/**
 * This site's own row, then the shared platform list. The hub and the eight
 * `/alternatives/<slug>` pages read the same array, so a row cannot say one
 * thing here and another on its own page.
 */
const platforms: Row[] = [
  {
    slug: '',
    name: 'DirTool',
    rhythm: { zh: '每周 · UTC 周一到周日', en: 'Weekly, Monday to Sunday (UTC)' },
    best: { zh: '独立开发者、个人创始人和小团队发布 SaaS、AI 工具与副业项目', en: 'Indie makers, solo founders and small teams shipping SaaS, AI tools and side projects' },
  },
  ...LAUNCH_PLATFORMS,
]

const planSteps = computed(() => [
  {
    n: '1',
    zh: '在本站选一个发布周，用七天收集投票和反馈。',
    en: 'Pick a launch week here and collect votes and feedback for seven days.',
  },
  {
    n: '2',
    zh: '再去与你的受众匹配的垂直站发布（开发者工具去 DevHunt，发布前去 BetaList）。',
    en: 'Post on a niche site that matches your audience (DevHunt for developer tools, BetaList for pre-launch).',
  },
  {
    n: '3',
    zh: '技术产品可以再发一条 Show HN。保持诚实、简短。',
    en: 'Share a Show HN post if your product is technical. Keep it honest and short.',
  },
  {
    n: '4',
    zh: '最后再去 Product Hunt，带着你的徽章、早期评价和已准备好的支持者名单。',
    en: 'Go to Product Hunt last, with your badge, early reviews and a list of supporters ready.',
  },
])

const faq = computed(() => [
  {
    q: { zh: '最好的 Product Hunt 替代品是什么？', en: 'What is the best Product Hunt alternative?' },
    a: {
      zh: '取决于你的产品。对独立开发者和小团队，本周榜这样的每周榜单比单日竞赛给发布更多时间、竞争更小。开发者工具可以选 DevHunt 和 Show HN；发布前项目适合 BetaList。',
      en: 'It depends on your product. For indie makers and small teams, a weekly board like ours gives a launch more time and less competition than a single day. For developer tools, DevHunt and Show HN are strong picks. For pre-launch startups, BetaList is a good fit.',
    },
  },
  {
    q: { zh: '我该在哪里发布我的创业项目？', en: 'Where should I launch my startup?' },
    a: {
      zh: '分散在几周、几个站发布：先上一个每周榜单，再选一个与受众匹配的垂直站，技术产品发 Show HN，等你有了愿意支持你的受众再去 Product Hunt。',
      en: 'Launch on several sites, spread over a few weeks: a weekly board, a niche site for your audience, Show HN if your product is technical, and Product Hunt when you have an audience ready to support you.',
    },
  },
  {
    q: { zh: '发布站对 SEO 有帮助吗？', en: 'Do launch sites help SEO?' },
    a: {
      zh: '产品页可以帮助读者了解用途和找到官网。搜索引擎自行决定是否收录及如何排序。',
      en: 'A product page helps readers evaluate the software and find the official site. Search engines decide which pages to index and how to rank them.',
    },
  },
  {
    q: { zh: '怎么给发布争取更多点赞？', en: 'How do I get more upvotes on a launch?' },
    a: {
      zh: '发布前先准备：清楚的标语、好看的 logo、一句话说明你服务谁，以及一份要通知的人的名单。把发布页发到 X、LinkedIn、Reddit 和你的邮件列表，并回复每一条评论。',
      en: 'Prepare before launch day: a clear tagline, a good logo, a short description of who it is for, and a list of people to tell. Share your launch page on X, LinkedIn, Reddit and your newsletter, and reply to every comment.',
    },
  },
])

const openFaq = ref<number | null>(null)

useSeo({
  title: computed(() =>
    pick('软件替代方案与发布平台对比 · DirTool', 'Software & Product Hunt Alternatives | DirTool'),
  ),
  description: computed(() =>
    pick(
      '对比主流产品发布平台的发布节奏与适合人群，以及如何用每周榜单做多站点发布。',
      'Compare AI software by use case, pricing and free access. Explore launch platforms including Product Hunt and weekly directories.',
    ),
  ),
})

/**
 * The answers below the fold are inside a closed accordion, so a crawler that
 * only reads the rendered DOM never sees them. The JSON-LD is generated from
 * the same array the accordion renders — the text cannot drift apart.
 */
useHead({
  script: [
    {
      type: 'application/ld+json',
      innerHTML: computed(() => schemaJson(itemListSchema('Comparisons', [
        ...(comparisons.value || []).map(group => ({ name: group.subject.name, path: '/alternatives/' + group.subject.slug })),
        ...LAUNCH_PLATFORMS.map(group => ({ name: group.name, path: localePath('/alternatives/' + group.slug) })),
      ]))),
    },
    {
      type: 'application/ld+json',
      innerHTML: computed(() =>
        JSON.stringify(
          faqPageSchema(
            faq.value.map((item) => ({
              question: isZh.value ? item.q.zh : item.q.en,
              answer: isZh.value ? item.a.zh : item.a.en,
            })),
          ),
        ),
      ),
    },
    {
      type: 'application/ld+json',
      innerHTML: computed(() =>
        JSON.stringify(
          breadcrumbSchema([
            { name: pick('发现', 'Discover'), path: '/' },
            { name: pick('发布平台对比', 'Launch platforms'), path: '/alternatives' },
          ]),
        ),
      ),
    },
  ],
})
</script>

<template>
  <div class="container alt-page">
    <nav class="breadcrumb" :aria-label="pick('面包屑', 'breadcrumb')">
      <NuxtLink :to="localePath('/')">{{ pick('发现', 'Discover') }}</NuxtLink>
      <Icon name="chevron-right" :size="14" />
      <span>{{ pick('发布平台对比', 'Launch platforms') }}</span>
    </nav>

    <header class="alt-head">
      <p class="alt-kicker">{{ pick('发布平台', 'LAUNCH PLATFORMS') }}</p>
      <h1>{{ pick('软件与发布平台对比', 'Software and launch platform alternatives') }}</h1>
      <p class="alt-lead">
        {{
          pick(
            '发布创业项目、SaaS 或副业项目的最佳去处，以及本站的对比。',
            'The best places to launch a startup, SaaS or side project, and how this site compares.',
          )
        }}
      </p>
      <p class="alt-note">
        {{
          pick(
            'Product Hunt 最出名，但 24 小时竞赛不是唯一的发布方式。每周榜单、垂直目录和社区也能带来投票、反馈和曝光，而且竞争往往更小。下面是主要平台如何比较。',
            'Product Hunt is the best-known launch site, but one 24-hour race is not the only way to launch. Weekly boards, niche directories and communities can bring you votes, feedback and traffic too, often with less competition. Here is how the main options compare.',
          )
        }}
      </p>
    </header>

    <section v-if="comparisons?.length" class="my-8" aria-labelledby="tool-comparisons">
      <h2 id="tool-comparisons" class="alt-h2">{{ pick('按使用场景对比软件', 'Compare software by task') }}</h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <NuxtLink v-for="group in comparisons" :key="group.subject.slug" :to="'/alternatives/' + group.subject.slug"
          class="rounded-xl border p-4 hover:bg-muted">
          <strong>{{ group.subject.name }} {{ pick('替代方案（英文）', 'alternatives') }} →</strong>
          <p class="mt-2 text-sm text-muted-foreground">{{ group.rows.map(item => item.name).join(' · ') }}</p>
        </NuxtLink>
      </div>
    </section>
    <section class="alt-table-wrap" aria-labelledby="alt-compare-title">
      <h2 id="alt-compare-title" class="alt-h2">{{ pick('平台对比', 'Compare platforms') }}</h2>
      <div class="alt-table-scroll">
        <table class="alt-table">
          <thead>
            <tr>
              <th scope="col">{{ pick('平台', 'Platform') }}</th>
              <th scope="col">{{ pick('发布节奏', 'Launch rhythm') }}</th>
              <th scope="col">{{ pick('适合', 'Best for') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(p, i) in platforms" :key="p.name" :class="{ 'is-ours': i === 0 }">
              <th scope="row">
                <NuxtLink v-if="!p.slug" :to="localePath('/')">{{ p.name }}</NuxtLink>
                <NuxtLink v-else :to="localePath(`/alternatives/${p.slug}`)">{{ p.name }}</NuxtLink>
              </th>
              <td>{{ isZh ? p.rhythm.zh : p.rhythm.en }}</td>
              <td>{{ isZh ? p.best.zh : p.best.en }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="alt-plan" aria-labelledby="alt-plan-title">
      <h2 id="alt-plan-title" class="alt-h2">{{ pick('一个简单的多站点发布计划', 'A simple multi-site launch plan') }}</h2>
      <ol class="alt-steps">
        <li v-for="step in planSteps" :key="step.n">
          <span class="alt-steps__n">{{ step.n }}</span>
          <p>{{ isZh ? step.zh : step.en }}</p>
        </li>
      </ol>
    </section>

    <section class="alt-cards" aria-labelledby="alt-cards-title">
      <h2 id="alt-cards-title" class="alt-h2">{{ pick('更多发布平台', 'More launch platforms') }}</h2>
      <div class="alt-card-grid">
        <NuxtLink
          v-for="p in platforms.slice(1)"
          :key="p.name"
          class="alt-card"
          :to="localePath(`/alternatives/${p.slug}`)"
        >
          <strong>{{ p.name }} {{ pick('替代品', 'alternative') }}</strong>
          <span>{{ isZh ? p.rhythm.zh : p.rhythm.en }}</span>
        </NuxtLink>
      </div>
    </section>

    <section class="alt-faq" aria-labelledby="alt-faq-title">
      <h2 id="alt-faq-title" class="alt-h2">{{ pick('开发者常问的问题', 'Questions makers ask') }}</h2>
      <div class="alt-faq__list">
        <article v-for="(item, i) in faq" :key="item.q.en" class="alt-faq__item">
          <h3>
            <button
              type="button"
              :aria-expanded="openFaq === i"
              :aria-controls="openFaq === i ? `alternatives-faq-panel-${i}` : undefined"
              @click="openFaq = openFaq === i ? null : i"
            >
              {{ isZh ? item.q.zh : item.q.en }}
              <Icon name="chevron-down" :size="18" :class="{ 'is-open': openFaq === i }" />
            </button>
          </h3>
          <Transition name="content-reveal">
            <p v-if="openFaq === i" :id="`alternatives-faq-panel-${i}`">{{ isZh ? item.a.zh : item.a.en }}</p>
          </Transition>
        </article>
      </div>
    </section>

    <section class="alt-cta">
      <h2>{{ pick('本周就发布你的产品', 'Launch your product this week') }}</h2>
      <p>
        {{
          pick(
            `介绍产品的目标用户、使用场景和价格。`,
            `Help readers understand who your product serves, how it works and what it costs.`,
          )
        }}
      </p>
      <div class="alt-cta__btns">
        <NuxtLink class="btn btn--primary" :to="localePath('/submit')">
          {{ pick('提交产品', 'Submit a product') }}
        </NuxtLink>
        <NuxtLink class="btn btn--outline" :to="localePath('/pricing')">
          {{ pick('查看定价', 'See pricing') }}
        </NuxtLink>
      </div>
    </section>

    <p class="alt-footnote">
      {{
        pick(
          '产品名称归各自所有者。其他平台的资料为一般性描述，可能变化；请以它们官网的当前规则与价格为准。',
          'Product names belong to their owners. Details about other platforms are general and can change; check their sites for current rules and prices.',
        )
      }}
    </p>
  </div>
</template>

<style scoped>
.alt-page { padding-top: 28px; padding-bottom: 60px; }
.alt-head { max-width: 760px; margin: 10px 0 32px; }
.alt-kicker { margin: 0; font-size: 12px; font-weight: 800; letter-spacing: 0.12em; color: #b45309; }
.alt-head h1 { margin: 8px 0 12px; font-size: 34px; letter-spacing: -0.03em; }
.alt-lead { margin: 0 0 10px; font-size: 18px; line-height: 1.5; color: var(--foreground); }
.alt-note { margin: 0; font-size: 14px; line-height: 1.7; color: var(--muted-foreground); }
.alt-h2 { margin: 36px 0 16px; font-size: 24px; letter-spacing: -0.02em; }
.alt-table-scroll { overflow-x: auto; border: 1px solid var(--border); border-radius: 14px; }
.alt-table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 14px; }
.alt-table th, .alt-table td { padding: 12px 14px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--border); }
.alt-table thead th { font-size: 12px; letter-spacing: 0.04em; color: var(--muted-foreground); background: var(--muted, #f6f6f4); }
.alt-table tbody tr:last-child th, .alt-table tbody tr:last-child td { border-bottom: 0; }
.alt-table tbody th { font-weight: 700; }
.alt-table a { color: inherit; text-decoration: none; }
.alt-table a:hover { color: #b45309; text-decoration: underline; }
.alt-table tr.is-ours { background: #fff8e8; }
.alt-table tr.is-ours th a { color: #b45309; }
.alt-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; counter-reset: none; }
.alt-steps li { display: flex; gap: 14px; align-items: flex-start; padding: 16px; border: 1px solid var(--border); border-radius: 14px; background: var(--card); }
.alt-steps__n { flex: none; width: 28px; height: 28px; border-radius: 50%; background: #14161a; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; }
.alt-steps p { margin: 2px 0 0; font-size: 14px; line-height: 1.6; }
.alt-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.alt-card { display: flex; flex-direction: column; gap: 6px; padding: 16px; border: 1px solid var(--border); border-radius: 14px; background: var(--card); text-decoration: none; color: inherit; }
.alt-card:hover { border-color: #d9a03a; }
.alt-card strong { font-size: 15px; }
.alt-card span { font-size: 13px; color: var(--muted-foreground); }
.alt-faq__list { border-top: 1px solid var(--border); }
.alt-faq__item { border-bottom: 1px solid var(--border); }
.alt-faq__item h3 { margin: 0; }
.alt-faq__item button { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 0; font-size: 15px; font-weight: 600; text-align: left; background: none; border: 0; cursor: pointer; color: inherit; }
.alt-faq__item button :deep(svg) { width: 18px; height: 18px; flex: none; transition: transform .15s; }
.alt-faq__item button :deep(svg.is-open) { transform: rotate(180deg); }
.alt-faq__item p { margin: 0 0 16px; font-size: 14px; line-height: 1.7; color: var(--muted-foreground); }
.alt-cta { margin-top: 40px; padding: 28px; border-radius: 18px; background: #fff7e6; border: 1px solid #f0d48a; }
.alt-cta h2 { margin: 0 0 8px; font-size: 26px; letter-spacing: -0.02em; }
.alt-cta p { margin: 0 0 18px; font-size: 14px; color: #6b531f; }
.alt-cta__btns { display: flex; flex-wrap: wrap; gap: 10px; }
.alt-footnote { margin-top: 26px; font-size: 12px; line-height: 1.6; color: var(--muted-foreground); }
@media (max-width: 640px) {
  .alt-head h1 { font-size: 28px; }
}
</style>
