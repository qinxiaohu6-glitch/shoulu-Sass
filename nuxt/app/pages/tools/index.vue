<script setup lang="ts">
/**
 * /tools — utility hub. Product listings live at /products.
 * Keyword research is not on this page.
 */
const { pick } = useLang()
const localePath = useLocalePath()

useSeo({
  title: computed(() => pick('工具 · DirTool', 'Tools · DirTool')),
  description: computed(() =>
    pick(
      '使用免费工具查询 Ahrefs 域名评分，或检查网页的 28 项 SEO 指标。',
      'Check your Ahrefs Domain Rating and run a free 28-point on-page SEO audit.',
    ),
  ),
})
</script>

<template>
  <div class="container tool-page">
    <header class="page-head">
      <p class="tool-kicker">TOOLS</p>
      <h1 class="page-title">{{ pick('工具', 'Tools') }}</h1>
      <p class="page-sub">
        {{
          pick(
            '查看域名评分，或检查页面能否被搜索引擎抓取和理解。',
            'Check your domain’s backlink profile or find issues that affect how search engines read your page.',
          )
        }}
      </p>
    </header>

    <div class="hub-grid">
      <NuxtLink class="hub-card" :to="localePath('/tools/dr-checker')">
        <p class="hub-card__kicker">AHREFS</p>
        <h2>Domain Rating (DR4)</h2>
        <p>
          {{
            pick(
              '输入域名，查看 Ahrefs 评估的外链强度，评分范围为 0–100。',
              'See how Ahrefs rates the strength of a domain’s backlink profile on a scale of 0–100.',
            )
          }}
        </p>
        <span>{{ pick('打开 DR 查询', 'Open DR checker') }} →</span>
      </NuxtLink>
      <NuxtLink class="hub-card" :to="localePath('/tools/seo-check')">
        <p class="hub-card__kicker">ON-PAGE</p>
        <h2>{{ pick('SEO 诊断', 'SEO check') }}</h2>
        <p>
          {{
            pick(
              '检查网页的 28 项 SEO 指标，查看修复建议并下载 PDF 报告。',
              'Run 28 on-page checks, see what to fix first and download your report as a PDF.',
            )
          }}
        </p>
        <span>{{ pick('打开 SEO 诊断', 'Open SEO check') }} →</span>
      </NuxtLink>
    </div>

  </div>
</template>

<style scoped>
.tool-kicker {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: var(--muted-foreground);
}
.hub-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 8px;
}
.hub-card {
  display: block;
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--card);
  color: inherit;
  text-decoration: none;
}
.hub-card h2 { margin: 8px 0; font-size: 22px; }
.hub-card p { margin: 0; color: var(--muted-foreground); font-size: 14px; line-height: 1.5; }
.hub-card span { display: inline-block; margin-top: 16px; font-weight: 750; }
.hub-card__kicker {
  margin: 0;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--muted-foreground);
}
@media (max-width: 720px) {
  .hub-grid { grid-template-columns: 1fr; }
}
</style>
