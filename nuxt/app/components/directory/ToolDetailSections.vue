<script setup lang="ts">
import type { DetailBlock } from '~~/shared/types/catalog'

const props = defineProps<{ toolName: string; overview: string; detail: DetailBlock }>()
const t = useDirectoryCopy()
const { pick } = useLang()
const steps = computed(() => props.detail.how_to_use.map(line => line.trim().replace(/^\d+[.)]\s*/, '')))
const plans = computed(() => (props.detail.pricing?.label ?? '').split(/\s+·\s+/).filter(Boolean).map(line => {
  const match = line.match(/^(.{1,24}?)(?:\s+(?=(?:from |每月 )?[$€£¥\d])|(?=[（(]))(.+)$/iu)
  if (!match) return { name: '', text: line }
  return { name: match[1], text: match[2]!.replace(/^[（(](.*)[）)]$/, '$1') }
}))
</script>

<template>
  <section v-if="overview" id="what-is">
    <h2>{{ t('directory.detail.what_is', { name: toolName }) }}</h2>
    <p class="profile-copy">{{ overview }}</p>
  </section>
  <section v-if="detail.features.length" id="features">
    <h2>{{ t('directory.detail.key_features', { name: toolName }) }}</h2>
    <ul class="feature-grid">
      <li v-for="(item, index) in detail.features" :key="index">
        <span aria-hidden="true" class="feature-no">{{ String(index + 1).padStart(2, '0') }}</span>
        <div>
          <h3 v-if="item.title">{{ item.title }}</h3>
          <p v-if="item.desc">{{ item.desc }}</p>
        </div>
      </li>
    </ul>
  </section>
  <section v-if="steps.length" id="how-to-use">
    <h2>{{ t('directory.detail.how_to_use_title', { name: toolName }) }}</h2>
    <ol class="guide-steps"><li v-for="(step, index) in steps" :key="index">{{ step }}</li></ol>
  </section>
  <section v-if="detail.use_cases.length" id="use-cases">
    <h2>{{ t('directory.detail.use_cases_title', { name: toolName }) }}</h2>
    <ul class="feature-grid">
      <li v-for="(item, index) in detail.use_cases" :key="index">
        <Icon name="circle-check" :size="18" />
        <div>
          <h3 v-if="item.title">{{ item.title }}</h3>
          <p v-if="item.desc">{{ item.desc }}</p>
        </div>
      </li>
    </ul>
  </section>
  <section v-if="detail.pros.length || detail.cons.length" id="pros-cons">
    <h2>{{ t('directory.detail.pros_cons_title', { name: toolName }) }}</h2>
    <div class="balance">
      <template v-for="side in ['pros', 'cons'] as const" :key="side">
        <div v-if="detail[side].length">
          <h3>{{ t(side === 'pros' ? 'directory.pros' : 'directory.cons') }}</h3>
          <ul>
            <li v-for="(item, index) in detail[side]" :key="index">
              <Icon :name="side === 'pros' ? 'check' : 'minus'" :size="16" /> {{ item }}
            </li>
          </ul>
        </div>
      </template>
    </div>
  </section>
  <section v-if="plans.length || detail.pricing?.url" id="pricing">
    <div class="section-heading">
      <h2>{{ toolName }} {{ pick('定价', 'pricing') }}</h2>
      <a v-if="detail.pricing?.url" :href="detail.pricing.url" rel="nofollow noopener noreferrer" target="_blank">
        {{ pick('官网定价', 'See pricing') }} <Icon name="arrow-up-right" :size="15" />
      </a>
    </div>
    <ul v-if="plans.length" class="product-plans">
      <li v-for="(plan, i) in plans" :key="i">
        <h3 v-if="plan.name">{{ plan.name }}</h3>
        <p>{{ plan.text }}</p>
      </li>
    </ul>
    <p class="pricing-note">{{ pick('套餐、价格与适用条件以产品官网为准。', 'Check the product website for current prices and plan limits.') }}</p>
  </section>
</template>

<style scoped>
.profile-copy { white-space: pre-line; font-size: 15.5px; line-height: 1.85; }
.feature-grid,.balance,.product-plans { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0,1fr)); }
.feature-grid li,.product-plans li,.balance > div {
  border-radius: 13px; padding: 17px; border: 1px solid var(--border);
  background: color-mix(in srgb, var(--muted) 34%, var(--card));
}
.feature-grid li { display: flex; align-items: flex-start; gap: 12px; }
.feature-grid li:only-child,.balance > div:only-child { grid-column: 1 / -1; }
.feature-no {
  flex: 0 0 29px; text-align: center; white-space: nowrap; color: var(--profile-accent);
  font: 600 12px/29px ui-monospace, monospace; background: var(--accent); border-radius: 9px;
}
h3 { font-size: 15px; line-height: 1.55; font-weight: 650; letter-spacing: -.015em; }
li p,.balance li,.pricing-note { color: var(--muted-foreground); font-size: 14px; line-height: 1.65; }
h3 + p { margin-top: 4px; }
.guide-steps { padding-left: 22px; list-style: decimal; font-size: 15px; line-height: 1.75; }
.guide-steps li + li,.balance li { margin-top: 8px; }
.balance li { display: flex; align-items: baseline; gap: 8px; }
.ic { color: var(--profile-accent); flex-shrink: 0; }
.product-plans { grid-template-columns: repeat(auto-fit,minmax(min(178px,100%),1fr)); }
.product-plans li { background: var(--card); }
.product-plans h3 { font-size: 17px; }
.pricing-note { margin-top: 12px; font-size: 13px; }
@media(max-width: 680px) {
  .feature-grid,.balance { grid-template-columns: minmax(0,1fr); gap: 8px; }
  .feature-grid li,.product-plans li,.balance > div { padding: 14px; }
  .product-plans li { display: flex; justify-content: space-between; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
  .product-plans h3 { font-size: 15px; }
  h3 + p { margin-top: 2px; }
}
</style>
