<script setup lang="ts">
const props = defineProps<{ value: string; label: string; icon: string }>()
const { pick } = useLang()
const copied = ref(false)
const fallback = ref(false)
const input = ref<HTMLInputElement>()
let timeout: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timeout))
async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    fallback.value = false
    copied.value = true
    clearTimeout(timeout)
    timeout = setTimeout(() => { copied.value = false }, 2200)
  } catch {
    fallback.value = true
    await nextTick()
    input.value?.select()
  }
}
</script>

<template>
  <button type="button" class="copy-action" @click="copy">
    <Icon :name="copied ? 'check' : icon" :size="15" />
    <span aria-live="polite">{{ copied ? pick('已复制', 'Copied') : label }}</span>
  </button>
  <input v-if="fallback" ref="input" readonly :aria-label="label" :value="value" @focus="input?.select()">
</template>

<style scoped>
input { width: 100%; min-width: 0; font-size: 13px; padding: 6px; border: 1px solid var(--border); border-radius: 6px; }
</style>
