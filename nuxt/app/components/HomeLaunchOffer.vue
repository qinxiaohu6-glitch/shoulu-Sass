<script setup lang="ts">
import { bundleActive } from '~~/shared/content/pricing'
import { claimLaunchOffer, launchOffer, offerCountdown, offerDeadline, sidebarPeriod } from '~~/shared/utils/launch-offer'
import { openAdWeeks, type AdAvailability } from '~/composables/useAds'

const { pick, isZh } = useLang()
const localePath = useLocalePath()
const dialog = ref<HTMLDialogElement>()
const homeBooking = useState<string>('home-bundle-week', () => '')
const { total, separate, saving } = launchOffer()
const now = ref(0)
const visible = ref(false)
const choosing = ref(false)
const loading = ref(false)
const failed = ref(false)
const weeks = ref<string[]>([])
const week = ref('')
const app = ref(false)
const countdown = computed(() => offerCountdown(now.value))
const units = computed(() => pick(['天', '时', '分', '秒'], ['d', 'h', 'm', 's']))
const benefits = computed(() => [
  pick('确认付款后立即发布', 'Instant publishing'),
  pick('永久 Dofollow 外链', 'Dofollow backlink'),
  pick('七天首页侧栏展示', '7 days in the sidebar'),
  pick('每周仅一个品牌', 'One brand per week'),
])

let timer: ReturnType<typeof setInterval> | undefined
function close() {
  dialog.value?.close()
  visible.value = false
  clearInterval(timer)
}
function sync() {
  now.value = Date.now()
  if (!bundleActive(now.value)) close()
}
function show() {
  sync()
  if (!bundleActive(now.value) || !dialog.value || dialog.value.open) return
  choosing.value = false
  visible.value = true
  dialog.value.showModal()
  timer = setInterval(sync, 1000)
}

async function chooseWeek() {
  if (!bundleActive()) return close()
  choosing.value = true
  loading.value = true
  dialog.value?.scrollTo(0, 0)
  const data = await $fetch<AdAvailability>('/api/ads/availability?slot=sidebar&weeks=1',
    { retry: 0, timeout: 9000 }).catch(() => null)
  failed.value = !data?.ok
  weeks.value = openAdWeeks(data)
  if (!weeks.value.includes(week.value)) week.value = weeks.value[0] ?? ''
  loading.value = false
}

async function proceed() {
  if (!bundleActive()) return close()
  if (loading.value || !weeks.value.includes(week.value)) return
  homeBooking.value = week.value
  close()
  await navigateTo({ path: localePath(app.value ? '/apps/submit' : '/submit'), query: { plan: 'boost' } })
}

function showOnce() {
  const modal = dialog.value
  if (!modal?.isConnected || modal.open || !bundleActive()) return
  if (claimLaunchOffer(window)) show()
}

onMounted(() => {
  // A restored browser history entry can keep the original dialog open.
  window.addEventListener('pagehide', close)
  if (!navigator.locks) return showOnce()
  // Simultaneous first visits in two tabs must not both win the storage check.
  void navigator.locks.request('dirtool:launch-offer', showOnce).catch(showOnce)
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', close)
  close()
})
defineExpose({ show })
</script>

<template>
  <dialog ref="dialog" class="launch-offer" aria-labelledby="offer-title" aria-describedby="offer-copy"
    @keydown.stop @click.self="close" @cancel.prevent="close">
    <div v-if="visible" class="offer-body">
      <button type="button" class="offer-close" :aria-label="pick('关闭优惠', 'Close offer')" @click="close">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M5 15L15 5" /></svg>
      </button>
      <p class="offer-eyebrow" :title="offerDeadline(isZh)">
        <i />{{ pick('新年优惠 · 截止 ', 'New Year Sale · Ends ') }}{{ offerDeadline(isZh, true) }}
      </p>
      <h2 id="offer-title">{{ choosing ? pick('选择你的推广周', 'Choose your week') : pick('新年首发组合', 'Save on your launch') }}</h2>
      <p id="offer-copy">{{ choosing
        ? pick('产品在付款后立即发布。选定的一周由你的品牌独占首页侧栏，付款后确认档期。',
          'Publish as soon as you pay. Your exclusive sidebar week is confirmed at checkout.')
        : pick('付款后立即上线，获得永久 dofollow 外链，再享一整周首页侧栏独家曝光。',
          'Publish instantly with a permanent dofollow backlink and a week of exclusive sidebar exposure.') }}</p>
      <div class="offer-price">
        <strong>{{ total }}</strong>
        <s :title="pick('单独购买合计', 'Total if purchased separately')">{{ separate }}</s>
        <b>{{ pick('省 ', 'Save ') }}{{ saving }}</b>
      </div>
      <p class="offer-plan">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffb000" d="M14 1 3 14h7L8 23l13-15h-8z" /></svg>
        {{ pick('极速收录 + 侧栏广告 · 一次性付款', 'Fast-Track + sidebar · one-time') }}
      </p>
      <div class="offer-ticket" role="timer" :title="offerDeadline(isZh)">
        <span class="offer-ends">{{ pick('距截止', 'Ends in') }}</span>
        <div class="offer-numbers">
          <span v-for="(part, i) in countdown" :key="i">{{ part }}<small>{{ units[i] }}</small></span>
        </div>
        <span class="offer-live"><i />{{ pick('进行中', 'Live') }}</span>
      </div>
      <template v-if="!choosing">
        <ul class="offer-benefits">
          <li v-for="benefit in benefits" :key="benefit">
            <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" /><path d="m6 10 2.4 2.4L14 7" /></svg>
            {{ benefit }}
          </li>
        </ul>
        <button class="offer-primary" type="button" @click="chooseWeek">
          {{ pick(`选择首发组合 · ${total}`, `Get the bundle for ${total}`) }} <span aria-hidden="true">↗</span>
        </button>
      </template>
      <div v-else class="offer-choose">
        <p v-if="loading" role="status">{{ pick('正在查询可订档期…', 'Checking available weeks…') }}</p>
        <template v-else-if="weeks.length">
          <div class="offer-types">
            <button type="button" :aria-pressed="!app" @click="app = false">{{ pick('网站 / SaaS', 'Website / SaaS') }}</button>
            <button type="button" :aria-pressed="app" @click="app = true">{{ pick('移动 / Mac 应用', 'Mobile / Mac app') }}</button>
          </div>
          <label for="offer-week">{{ pick('侧栏广告档期', 'Sidebar week') }}</label>
          <select id="offer-week" v-model="week">
            <option v-for="date in weeks" :key="date" :value="date">{{ sidebarPeriod(date, isZh) }}</option>
          </select>
          <button class="offer-primary" type="button" @click="proceed">
            {{ app ? pick('提交应用', 'Submit my app') : pick('提交产品', 'Submit my product') }} <span aria-hidden="true">→</span>
          </button>
        </template>
        <template v-else>
          <p role="status">{{ failed ? pick('暂时无法读取档期。', 'We couldn’t load the calendar.') : pick('近期的侧栏广告已订满。', 'All upcoming sidebar weeks are booked.') }}</p>
          <button v-if="failed" type="button" class="offer-primary" @click="chooseWeek">{{ pick('重试', 'Try again') }}</button>
          <NuxtLink v-else class="offer-primary" :to="localePath('/pricing')">{{ pick('查看其他方案', 'Explore other plans') }}</NuxtLink>
        </template>
      </div>
      <div class="offer-footer">
        <button v-if="choosing" type="button" @click="choosing = false">{{ pick('返回', 'Back') }}</button>
        <NuxtLink v-else :to="localePath('/pricing')">{{ pick('查看价格', 'See pricing') }}</NuxtLink>
        <span aria-hidden="true">•</span>
        <button type="button" @click="close">{{ pick('稍后再说', 'Not now') }}</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
:global(html:has(dialog.launch-offer[open])) { overflow: hidden; }
.launch-offer { position: fixed; inset: 0; margin: auto; width: min(430px, calc(100vw - 28px)); max-width: none; max-height: calc(100dvh - 28px); padding: 0; border: 1px solid #e6e6e9; border-radius: 31px; background: white; color: #0a0a0c; box-shadow: 0 20px 65px #0002; overscroll-behavior: contain; color-scheme: light; }
.launch-offer:focus { outline: none; }
.launch-offer::backdrop { background: rgb(15 15 18 / 52%); backdrop-filter: blur(5px); }
.offer-body { position: relative; padding: 36px 26px 24px; background: radial-gradient(ellipse 65% 48% at 97% 0%,#ffe6de,transparent),radial-gradient(ellipse 60% 42% at 0 0,#ededee,transparent),white; text-align: left; }
.launch-offer button { cursor: pointer; font: inherit; color: inherit; }
.launch-offer :focus-visible { outline: 3px solid #e37541; outline-offset: 3px; }
.launch-offer .offer-close { position: absolute; top: 17px; right: 17px; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; border: 1px solid #dedee3; background: #ffffffaa; color: #66666e; }
.offer-close:hover { background: white; }
.offer-close svg { width: 20px; height: 20px; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
.offer-eyebrow { display: flex; align-items: center; gap: 7px; margin: 0 30px 0 0; font-size: 11px; line-height: 1.35; font-weight: 750; color: #a6360b; text-transform: uppercase; letter-spacing: .135em; }
.offer-eyebrow i, .offer-live i { flex: none; width: 6px; height: 6px; border-radius: 50%; background: #ff6a38; }
#offer-title { font-size: clamp(22px, 6vw, 28px); line-height: 1.15; font-weight: 780; color: #0a0a0c; margin: 15px 0 6px; letter-spacing: -.045em; }
#offer-copy { margin: 0; color: #666672; font-size: 14px; line-height: 1.52; }
.offer-price { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; margin: 18px 0 5px; }
.offer-price strong { font-size: clamp(34px, 10vw, 43px); line-height: 1.08; letter-spacing: -.055em; font-weight: 800; }
.offer-price s { color: #9797a2; font-size: 16px; font-weight: 600; }
.offer-price b { color: white; background: #0a0a0b; padding: 6px 11px; border-radius: 99px; font-size: 12px; margin-left: auto; align-self: center; line-height: 1.25; }
.offer-plan { display: flex; gap: 5px; align-items: center; margin: 0; font-size: 13.5px; color: #696975; font-weight: 520; }
.offer-plan svg { width: 16px; height: 16px; }
.offer-ticket { display: flex; align-items: center; justify-content: space-between; gap: 8px; position: relative; padding: 0 15px; margin: 22px 0 18px; min-height: 63px; border-radius: 17px; background: #101012; color: white; }
.offer-ticket::before,.offer-ticket::after { position: absolute; top: calc(50% - 9px); width: 18px; height: 18px; content: ''; background: white; border-radius: 50%; }
.offer-ticket::before { left: -9px; }
.offer-ticket::after { right: -9px; }
.offer-ends { flex: none; width: 42px; color: #aaaab2; font-size: 11px; font-weight: 650; text-transform: uppercase; letter-spacing: .11em; }
.offer-numbers { display: flex; justify-content: center; align-items: baseline; font-size: 19px; font-variant-numeric: tabular-nums; font-weight: 720; }
.offer-numbers span { white-space: nowrap; }
.offer-numbers span + span::before { content: ':'; margin: 0 6px; color: #606065; }
.offer-numbers small { color: #a7a7ad; font-size: 11px; margin-left: 2px; font-weight: 530; }
.offer-live { display: flex; align-items: center; gap: 5px; border-radius: 50px; background: #060607; font-size: 11px; font-weight: 650; padding: 5px 8px; white-space: nowrap; }
.offer-live i { background: #bcbcc1; }
.offer-benefits { display: grid; grid-template-columns: auto auto; gap: 12px 10px; margin: 0 0 22px; padding: 0; list-style: none; }
.offer-benefits li { display: flex; align-items: center; gap: 7px; font-size: 13px; color: #393940; line-height: 1.35; }
.offer-benefits svg { width: 19px; height: 19px; flex: none; fill: #f5f5f6; stroke: #b1b1b8; }
.offer-benefits path { fill: none; stroke: #151518; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.launch-offer .offer-primary { display: flex; gap: 9px; justify-content: center; align-items: center; width: 100%; min-height: 52px; padding: 10px; background: #0a0a0b; border-radius: 99px; font-size: 16px; color: white; font-weight: 665; box-shadow: 0 14px 29px -14px #b4eb47; text-decoration: none; }
.offer-primary:hover { background: #28282b; transform: translateY(-1px); }
.offer-primary span { font-size: 18px; font-weight: 450; }
.offer-footer { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 14px; font-size: 13px; font-weight: 530; color: #696973; }
.offer-footer a { color: #37373e; }
.offer-footer span { color: #bcbcc1; }
.offer-footer button,.offer-footer a { padding: 4px; text-decoration: none; }
.offer-footer button:hover,.offer-footer a:hover { text-decoration: underline; }
.offer-choose { display: grid; gap: 10px; font-size: 14px; }
.offer-types { display: flex; border: 1px solid #ddd; border-radius: 12px; padding: 3px; }
.offer-types button { flex: 1; padding: 9px 4px; border-radius: 9px; font-size: 13px; }
.offer-types [aria-pressed=true] { background: #ffe8d6; font-weight: 650; color: #8b3300; }
.offer-choose select { border-radius: 10px; border: 1px solid #ccc; background: white; color: #171719; font-size: 16px; padding: 10px; min-width: 0; }
@media (max-width: 425px) {
  .offer-body { padding: 31px 19px 19px; }
  .offer-eyebrow { font-size: 10px; letter-spacing: .09em; }
  .offer-ticket { gap: 4px; padding: 0 12px; }
  .offer-numbers { font-size: 17px; }
  .offer-numbers span + span::before { margin-inline: 4px; }
  .offer-benefits li { font-size: 12px; gap: 5px; }
  .offer-live { padding: 4px; }
}
@media (max-width: 372px) {
  .offer-live { display: none; }
  .offer-price { gap: 5px; }
  .offer-price b { font-size: 11px; padding: 5px 7px; }
  .offer-price s { font-size: 13px; }
  .offer-price strong { font-size: 31px; }
}
@media (max-height: 590px) {
  .offer-body { padding-top: 24px; padding-bottom: 16px; }
  .offer-ticket { min-height: 48px; margin-block: 12px; }
  .offer-benefits { margin-bottom: 12px; }
  .offer-price { margin-top: 10px; }
}
</style>
