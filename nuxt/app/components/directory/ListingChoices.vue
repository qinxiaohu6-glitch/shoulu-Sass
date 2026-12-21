<script setup lang="ts">
import { recordMetric } from '~/utils/recordMetric'
import type { listingOffer } from '~~/shared/utils/listing-offers'

const plan = defineModel<string>({ required: true })
defineProps<{ options: ReturnType<typeof listingOffer>[] }>()
const { pick } = useLang()
const group = ref<HTMLElement>()
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!group.value || !('IntersectionObserver' in window)) return
  observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    recordMetric('plans_shown', plan.value)
    observer?.disconnect()
  })
  observer.observe(group.value)
})
onBeforeUnmount(() => observer?.disconnect())
function select(id: string) {
  plan.value = id
  recordMetric('plan_selected', id)
}
</script>

<template>
  <div id="listing-choices" ref="group" class="grid gap-4 md:grid-cols-2" role="group" :aria-label="pick('选择收录方案', 'Choose a listing plan')">
    <button
      v-for="option in options"
      :key="option.id"
      type="button"
      :aria-pressed="plan === option.id"
      class="choice"
      @click="select(option.id)"
    >
      <span class="choice-title">
        <span>{{ option.name }}</span>
        <span v-if="option.badge" class="choice-badge">{{ option.badge }}</span>
      </span>
      <span class="choice-price">
        <s v-if="option.original">{{ option.original }}</s>
        <strong>{{ option.price }}</strong> {{ option.unit }}
      </span>
      <span class="choice-benefits">
        <span v-for="feature in option.features" :key="feature"><b aria-hidden="true">✓</b> {{ feature }}</span>
      </span>
      <span class="choice-action">
        {{ plan === option.id ? pick('已选', 'Selected') : pick('选择方案', 'Select plan') }}
      </span>
    </button>
  </div>
</template>

<style scoped>
#listing-choices .choice { display: flex; flex-direction: column; min-width: 0; padding: 20px; border: 1px solid #d7d9de; border-radius: 16px; text-align: left; background: #fff; cursor: pointer; color: #202327; }
#listing-choices .choice[aria-pressed=true] { background: #fffbf4; border-color: #b83c0a; box-shadow: 0 0 0 1px #b83c0a; }
#listing-choices .choice:hover { border-color: #b83c0a; }
.choice-title, .choice-price { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.choice-title { font-size: 17px; line-height: 1.35; font-weight: 720; }
.choice-badge { font-weight: 650; font-size: 11px; border-radius: 20px; padding: 4px 8px; color: #833600; background: #ffeaca; }
#listing-choices .choice-price { margin: 12px 0; font-size: 13px; color: #51545b; }
.choice-price strong { color: #202327; font-size: 30px; letter-spacing: -.04em; line-height: 1.2; }
.choice-benefits { display: grid; gap: 8px; margin-bottom: 20px; font-size: 14px; line-height: 1.5; }
.choice-benefits > span { display: flex; gap: 8px; }
.choice-benefits b { color: #167347; }
.choice-action { margin-top: auto; color: #52545b; font-size: 13px; font-weight: 650; }
.choice[aria-pressed=true] .choice-action { color: #a23d0a; }
@media (max-width: 767px) {
  #listing-choices .choice { padding: 16px; }
  #listing-choices .choice:last-child { order: -1; }
}
</style>
