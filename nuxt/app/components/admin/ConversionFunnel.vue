<script setup lang="ts">
import { submissionStages, submissionIssues } from '~~/shared/utils/metrics'
import type { funnel } from '~~/server/utils/metrics'
type Report = Awaited<ReturnType<typeof funnel>>
const api = useAdminApi()
const range = ref('7d')
const { data, refresh, status, error } = await useAsyncData<Report>(
  'admin-conversions',
  () => api.get<Report>('/api/admin/analytics/funnel?range=' + range.value),
  { watch: [range] },
)
const steps = [
  ['plans_shown', '方案可见'], ['plan_selected', '主动选择'], ['checkout_start', '发起支付'],
  ['checkout_redirect', '发起跳转'], ['checkout_error', '打开失败'],
] as const
const segments = [
  ['free', '普通免费'], ['badge', '徽章'], ['boost', '极速'], ['bundle', '组合'], ['sidebar', '右栏'], ['board', '发布榜'], ['app', 'App 广告'],
] as const
const totals = computed(() => [
  ['页面浏览', data.value?.views],
  ['产品提交', data.value?.submissions.reduce((sum, row) => sum + row.n, 0)],
  ['创建订单', data.value?.orders],
  ['已生成付款链接', data.value?.issued],
  ['确认付款', data.value?.paid.reduce((sum, row) => sum + row.n, 0)],
  ['实收金额', data.value?.paid.map(row => row.currency.toUpperCase() + ' ' + (row.cents / 100).toFixed(2)).join(' · ') || '—'],
])
const productClicks = computed(() => (data.value?.events ?? [])
  .filter(row => row.kind === 'product_click').sort((a, b) => b.n - a.n))

const stageNames = ['链接', '产品详情', '媒体与定价', '审核方式']
const reasons: Record<typeof submissionIssues[number], string> = {
  url:'链接无效', lookup:'抓取失败', duplicate:'重复产品', copy:'介绍或名称', category:'分类', tags:'标签',
  media_url:'媒体或下载链接', personal_daily_limit:'个人限额', global_daily_limit:'全站限额',
  email_unverified:'邮箱未验证', server:'请求失败', other:'其他校验',
}
const flow = (key: string) => count('submit_flow', key)
function count(kind: string, segment: string) {
  return data.value?.events.find(row => row.kind === kind && row.segment === segment)?.n ?? 0
}
</script>

<template>
  <section class="min-w-0 space-y-4 rounded-xl border bg-card p-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">流量与付费转化</h2>
      <div class="flex items-center gap-2 text-sm">
        <select v-model="range" aria-label="统计周期" class="rounded border bg-background p-2">
          <option value="24h">近 24 小时</option>
          <option value="7d">近 7 天</option>
          <option value="30d">近 30 天</option>
        </select>
        <button type="button" class="rounded border px-3 py-2" :disabled="status === 'pending'" @click="refresh()">刷新</button>
      </div>
    </div>
    <p v-if="error" role="alert">统计读取失败，请稍后刷新。</p>
    <p v-else-if="!data">正在加载统计…</p>
    <template v-else>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div v-for="[label, value] in totals" :key="label" class="rounded-lg bg-muted/50 p-3">
          <p class="text-xs text-muted-foreground">{{ label }}</p>
          <p class="mt-1 text-lg font-semibold tabular-nums">{{ value }}</p>
        </div>
      </div>
      <div class="flex flex-wrap gap-3 text-sm">
        <span v-for="row in data.submissions" :key="row.listing_type + row.plan">
          {{ row.listing_type === 'app' ? 'App' : '网站' }} · {{ row.plan }} 提交 {{ row.n }}
        </span>
      </div>
      <h3 class="font-medium">投稿流程</h3>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div v-for="(stage,i) in submissionStages" :key="stage" class="rounded-lg border p-3 text-sm">
          <strong>{{ i+1 }}. {{ stageNames[i] }}</strong>
          <p>到达 {{ flow(stage) }} · 离开 {{ flow('exit_'+stage) }}</p>
        </div>
      </div>
      <p class="text-sm">已填链接但未开始检测就离开 {{ flow('link_unchecked') }} · 检测链接 {{ flow('check') }}
        · 转登录 {{ flow('login') }} · 尝试提交 {{ flow('attempt') }}
        · 新建普通 {{ flow('standard') }} / 徽章 {{ flow('badge') }} / 付费待支付 {{ flow('paid') }}</p>
      <div class="flex flex-wrap gap-2 text-sm">
        <span v-for="key in submissionIssues" :key="key" class="rounded bg-muted px-2 py-1">{{ reasons[key] }} {{ flow(key) }}</span>
      </div>
      <p class="text-xs text-muted-foreground">按每次打开表单去重，提交、转登录或离开时汇总。离开指最后停留步骤，可能包含刷新，关闭浏览器可能漏报。实际投稿以入库为准。</p>
      <div class="max-w-full overflow-x-auto">
        <table class="w-full whitespace-nowrap text-right text-sm tabular-nums">
          <thead>
            <tr class="text-muted-foreground">
              <th class="p-2 text-left">方案</th>
              <th v-for="[key, label] in steps" :key="key" class="p-2">{{ label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="[id, name] in segments" :key="id" class="border-t">
              <th class="p-2 text-left">{{ name }}</th>
              <td v-for="[key] in steps" :key="key" class="p-2">
                {{ (key === 'plans_shown' && !['free','boost','badge'].includes(id)) || (key === 'plan_selected' && !['boost','free','badge','bundle'].includes(id)) || (key.startsWith('checkout') && ['free','badge'].includes(id)) ? '—' : count(key, id) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <h3 class="font-medium">产品官网及商店点击</h3>
      <p v-if="!productClicks.length" class="text-sm text-muted-foreground">本期暂无从详情页前往官网或商店的点击。</p>
      <div v-for="row in productClicks" :key="row.segment" class="flex justify-between gap-2 border-t py-2 text-sm">
        <span class="break-all">{{ row.segment }}</span><span>{{ row.n }}</span>
      </div>
      <h3 class="font-medium">广告效果</h3>
      <p v-if="!data.ads.length" class="text-sm text-muted-foreground">本期暂无广告展示或点击记录。</p>
      <div v-for="ad in data.ads" :key="ad.segment" class="flex flex-wrap justify-between gap-2 border-t py-2 text-sm">
        <span>{{ ad.name || ad.segment }} · {{ ad.slot }}</span>
        <span>{{ ad.views }} 次可见展示 · {{ ad.clicks }} 次点击 · {{ ad.views ? (100 * ad.clicks / ad.views).toFixed(1) + '%' : '—' }}</span>
      </div>
      <p class="text-xs leading-5 text-muted-foreground">
        按小时统计，包含当前小时。12 月 22 日改版前的浏览量含部分爬虫，改版后按可见页面计数。方案可见按当时选中项归类，跳转表示已尝试打开付款页。
        提交、订单和实收分别按入库、创建和支付确认时间统计。广告至少一半进入视口才算展示，同页同广告只记一次。
      </p>
    </template>
  </section>
</template>
