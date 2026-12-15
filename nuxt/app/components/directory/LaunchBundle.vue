<script setup lang="ts">
import { bundleActive, LAUNCH_BUNDLE } from '~~/shared/content/pricing'
import { centsLabel } from '~~/shared/content/campaign'
import { effectiveAmountCents, effectiveAdCents } from '~~/shared/utils/pricing-effective'
import { openAdWeeks, type AdAvailability } from '~/composables/useAds'

const { pick, isZh } = useLang()
const selected = defineModel<string>({ required: true })
const options = ref<string[]>([])
const candidate = ref('')
const modal = ref<HTMLDialogElement>()
const now = ref(Date.now())
const active = computed(() => bundleActive(now.value))
const total = centsLabel(LAUNCH_BUNDLE.cents)
const separate = effectiveAmountCents('listing', 'boost') + effectiveAdCents('sidebar', 1)
const saving = centsLabel(separate - LAUNCH_BUNDLE.cents)
const remaining = computed(() => {
  const sec = Math.max(0, Math.floor((LAUNCH_BUNDLE.endsAt - now.value) / 1000))
  const time = [Math.floor(sec / 3600) % 24, Math.floor(sec / 60) % 60, sec % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
  return Math.floor(sec / 86400) + pick(' 天 ', 'd ') + time
})
function period(start: string) {
  const date = new Date(start + 'T00:00:00Z')
  const format = (day: Date) => day.toLocaleDateString(isZh.value ? 'zh-CN' : 'en-US',
    { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return format(date) + ' – ' + format(new Date(date.getTime() + 6 * 86400000))
}
async function load() {
  if (!active.value) return
  const data = await $fetch<AdAvailability>('/api/ads/availability?slot=sidebar&weeks=1', { retry: 0 }).catch(() => null)
  options.value = openAdWeeks(data)
  if (!options.value.includes(candidate.value)) {
    candidate.value = options.value.includes(selected.value) ? selected.value : options.value[0] ?? ''
  }
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  void load()
  if (active.value) timer = setInterval(() => {
    now.value = Date.now()
    if (!active.value) { modal.value?.close(); clearInterval(timer) }
  }, 1000)
})
onBeforeUnmount(() => clearInterval(timer))
function show() {
  candidate.value = selected.value || options.value[0] || ''
  modal.value?.showModal()
  void load()
}
function choose() {
  if (!bundleActive() || !options.value.includes(candidate.value)) return
  selected.value = candidate.value
  modal.value?.close()
}
</script>

<template>
  <div v-if="(active && options.length) || selected" class="mt-3 rounded-xl border border-orange-300 bg-orange-50 p-4 text-stone-950" data-bundle>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <strong class="text-sm">{{ pick('首发组合', 'Launch Bundle') }} · {{ total }}</strong>
      <span v-if="active" class="rounded-full bg-orange-200 px-2 py-1 text-xs font-semibold">{{ pick('省', 'Save ') }}{{ saving }}</span>
    </div>
    <p class="my-2 text-sm">{{ pick('立即上线，另享首页右栏独占一周。', 'Launch now and get the homepage sidebar for one full week.') }}</p>
    <p v-if="selected" class="mb-2 text-sm font-semibold">{{ period(selected) }} · {{ active ? pick('已选择，付款后确认', 'Selected, confirmed after payment') : pick('已过期，请移除', 'Offer expired. Remove to continue.') }}</p>
    <div class="flex flex-wrap items-center gap-3 text-xs">
      <button v-if="active" type="button" class="bundle-cta rounded-full bg-stone-950 px-4 py-2 font-medium" @click="show">
        {{ selected ? pick('更换档期', 'Change week') : pick('选择广告周次', 'See available weeks') }} →
      </button>
      <button v-if="selected" type="button" class="underline" @click="selected = ''">{{ pick('移除组合', 'Remove bundle') }}</button>
      <span v-else class="tabular-nums">{{ pick('剩余 ', 'Ends in ') }}{{ remaining }}</span>
    </div>
    <dialog ref="modal" class="m-auto w-[min(92vw,420px)] rounded-3xl bg-white p-0 text-stone-950 shadow-xl backdrop:bg-black/55" aria-labelledby="bundle-heading">
      <div class="bg-gradient-to-b from-orange-50 to-white p-6">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-widest text-orange-800">{{ pick('新年首发优惠', 'New Year offer') }}</span>
          <button type="button" :aria-label="pick('关闭', 'Close')" class="size-9 rounded-full border border-stone-300 text-xl" @click="modal?.close()">×</button>
        </div>
        <h3 id="bundle-heading" class="mt-3 text-2xl font-bold tracking-tight">{{ pick('现在上线，锁定一周首页曝光', 'Launch now with a week in the sidebar') }}</h3>
        <p class="mt-2 text-sm text-stone-600">{{ pick('付款后立即发布。选定的一周在首页和最新收录页展示你的名称、图标和标语。', 'Publish on payment. Your name, icon and tagline appear on the homepage and Just Added for the week you choose.') }}</p>
        <div class="my-4 flex flex-wrap items-center gap-3">
          <strong class="text-4xl tracking-tight">{{ total }}</strong>
          <div class="flex flex-col text-sm">
            <strong class="text-orange-800">{{ pick('省 ', 'Save ') }}{{ saving }}</strong>
            <span class="text-xs text-stone-600">{{ pick('单买合计 ', 'Bought separately ') }}{{ centsLabel(separate) }}</span>
          </div>
        </div>
        <div class="rounded-xl bg-stone-950 p-3 text-center text-white">
          <p class="text-lg font-bold tabular-nums">{{ remaining }}</p>
          <p class="text-xs text-stone-300">{{ pick('北京时间 2027 年 1 月 1 日零点截止', 'Ends Jan 1, 2027 at 00:00 UTC+8') }}</p>
        </div>
        <label class="mt-5 block text-sm font-semibold" for="bundle-week">{{ pick('右栏档期 · 每周一个品牌', 'Sidebar week · one brand per week') }}</label>
        <select id="bundle-week" v-model="candidate" class="mt-2 w-full rounded-lg border border-stone-300 bg-white p-3">
          <option v-for="week in options" :key="week" :value="week">{{ period(week) }}</option>
        </select>
        <button type="button" class="bundle-cta mt-4 w-full rounded-full bg-orange-700 p-3 font-semibold" :disabled="!candidate" @click="choose">
          {{ pick('选择组合', 'Select bundle') }} · {{ total }} →
        </button>
        <p class="mt-2 text-center text-xs text-stone-600">{{ pick('仅一次付款，不自动续费。选择后仍可修改。', 'One payment. No renewal. You can change this before checkout.') }}</p>
        <button type="button" class="mt-4 w-full text-center text-sm underline" @click="modal?.close()">{{ pick('暂不更改', 'Keep current selection') }}</button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
button.bundle-cta { color: #fff; }
button.bundle-cta:hover { filter: brightness(1.15); }
button.bundle-cta:focus-visible { outline: 3px solid #c2410c; outline-offset: 3px; }
</style>
