<script setup lang="ts">
const props = defineProps<{ product: string; authenticated: boolean; app: boolean }>()
const proof = defineModel<string>({ required: true })
const { pick } = useLang()
const custom = ref(false)
const address = ref('')
const page = computed(() => props.app || custom.value ? address.value.trim() : props.product)
const html = ref('')
const note = ref('')
const copied = ref(false)
const codeBox = useTemplateRef<HTMLTextAreaElement>('codeBox')
const manual = ref(false)
const preparing = ref(false)
let revision = 0
watch([() => props.product, () => props.authenticated], ([product, authenticated], _, cleanup) => {
  html.value = ''
  copied.value = false
  custom.value = false
  address.value = ''
  manual.value = false
  preparing.value = false
  if (!import.meta.client || !authenticated || !product) return
  let active = true
  const timer = setTimeout(async () => {
    preparing.value = true
    try {
      const result = await $fetch('/api/listing-badge', { method: 'POST', body: { product, page: product } })
      if (active) html.value = result.html
    } catch { if (active) note.value = pick('请检查产品网址，或重新登录后重试。', 'Check your product URL or sign in again.') }
    finally { if (active) preparing.value = false }
  }, 200)
  cleanup(() => { active = false; clearTimeout(timer) })
}, { immediate: true })
watch([page, () => props.product, () => props.authenticated], () => { revision++; proof.value = ''; note.value = '' }, { flush: 'sync' })
async function verify() {
  const current = revision
  proof.value = ''
  if (!page.value) { note.value = pick('请填入已安装徽章的官网页面。', 'Enter the website page where you published your badge.'); return false }
  try {
    const result = await $fetch('/api/listing-badge', { method: 'POST', body: { product: props.product, page: page.value, verify: true } })
    if (current !== revision) return false
    proof.value = result.proof
    note.value = result.proof ? '' : pick('在此页未找到专属徽章，请确认网站改动已经发布。', 'Your badge was not found on this page. Check that your website changes are published.')
    return Boolean(result.proof)
  } catch {
    if (current === revision) note.value = pick('无法读取该页面，请检查安装地址后重试。', 'Could not read this page. Check the installation address and try again.')
    return false
  }
}
defineExpose({ verify })

async function copy() {
  try { await navigator.clipboard.writeText(html.value); copied.value = true }
  catch {
    manual.value = true
    await nextTick()
    codeBox.value?.select()
  }
}
</script>
<template>
  <div class="mt-3 grid min-w-0 gap-3 rounded-xl border bg-card p-4">
    <img src="/badge.svg" width="180" height="48" alt="Listed on DirTool">
    <p>{{ pick('把代码粘贴到官网页脚并发布。提交时自动验证，通过后进入免费优先审核。', 'Paste the code into your website footer and publish. We verify it when you submit for free priority review.') }}</p>
    <template v-if="authenticated">
      <button v-if="html" type="button" class="min-h-10 justify-self-start rounded-lg bg-primary px-4 font-semibold text-primary-foreground" @click="copy">
        {{ copied ? pick('已复制 · 再次复制', 'Copied · Copy again') : pick('复制徽章代码', 'Copy badge code') }}
      </button>
      <small v-if="preparing" role="status">{{ pick('正在准备代码…', 'Preparing your code…') }}</small>
      <textarea v-if="manual" ref="codeBox" :value="html" readonly aria-label="HTML" rows="3" class="w-full rounded border p-2 text-xs" />
      <small v-if="!app && !custom" class="break-all">{{ pick('验证页面', 'Verification page') }} · {{ product }}
        <button type="button" class="ml-2 underline" @click="address = product; custom = true">{{ pick('改用其他页面', 'Use another page') }}</button>
      </small>
      <label v-else class="grid gap-1 text-sm">{{ pick('安装徽章的官网页面', 'Website page containing your badge') }}
        <input v-model="address" inputmode="url" placeholder="https://" class="w-full min-w-0 rounded border p-2">
      </label>
      <p v-if="note" role="status" class="text-sm">{{ note }}</p>
    </template>
  </div>
</template>
