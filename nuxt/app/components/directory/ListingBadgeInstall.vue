<script setup lang="ts">
const props = defineProps<{ product: string; authenticated: boolean; app: boolean }>()
const proof = defineModel<string>({ required: true })
const { pick } = useLang()
const page = ref('')
const html = ref('')
const note = ref('')
const busy = ref(false)
let generation = 0
watch(() => props.product, value => { page.value = props.app ? '' : value }, { immediate: true })
watch([() => props.product, page], () => {
  generation++
  html.value = ''
  proof.value = ''
  note.value = ''
}, { flush: 'sync' })

async function check(verify: boolean) {
  const current = generation
  busy.value = true
  try {
    const result = await $fetch('/api/listing-badge', {
      method: 'POST', body: { product: props.product, page: page.value, verify },
    })
    if (generation !== current) return
    html.value = result.html
    proof.value = result.proof
    note.value = verify ? result.proof
      ? pick('徽章已验证，可提交优先审核。', 'Badge verified. Your listing is ready for priority review.')
      : pick('此页还没有找到徽章。发布代码后再验证。', 'Badge not found. Publish the embed on this page and verify again.') : ''
  } catch {
    if (current === generation) note.value = pick('无法读取安装页，请使用可公开访问的最终网址。', 'Enter the public installation page URL after any redirects.')
  } finally { busy.value = false }
}
async function copy() {
  try { await navigator.clipboard.writeText(html.value); note.value = pick('已复制。', 'Copied.') }
  catch { note.value = pick('请选择并复制下方代码。', 'Select and copy the code below.') }
}
</script>
<template>
  <div class="mt-3 grid min-w-0 gap-3 rounded-xl border bg-card p-4">
    <img src="/badge.svg" width="180" height="48" alt="Listed on DirTool">
    <p>{{ pick('在产品官网安装徽章，验证后免费优先审核，不占每日名额。', 'Display the badge on your product website for free priority review. No daily submission cap.') }}</p>
    <p v-if="!authenticated">{{ pick('先登录，然后生成专属安装代码。', 'Sign in to get your embed code.') }}</p>
    <template v-else>
      <label class="grid gap-1">{{ pick('徽章安装页网址', 'Badge installation URL') }}
        <input v-model.trim="page" type="url" placeholder="https://" class="min-w-0 rounded border p-2">
      </label>
      <button v-if="!html" type="button" :disabled="busy || !page" class="justify-self-start underline" @click="check(false)">{{ pick('生成安装代码', 'Get embed code') }}</button>
      <template v-else>
        <textarea :value="html" readonly aria-label="HTML" rows="3" class="w-full rounded border p-2 font-mono text-xs" />
        <div class="flex flex-wrap gap-4">
          <button type="button" class="underline" @click="copy">{{ pick('复制 HTML', 'Copy HTML') }}</button>
          <button type="button" class="underline" :disabled="busy" @click="check(true)">{{ pick('验证已安装的徽章', 'Verify installation') }}</button>
        </div>
      </template>
      <p v-if="note" role="status" class="text-sm">{{ note }}</p>
    </template>
  </div>
</template>
