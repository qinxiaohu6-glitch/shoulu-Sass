<script setup lang="ts">
const props = defineProps<{ submissionId: string; initialPage: string; deadline: number }>()
const emit = defineEmits<{ verified: [] }>()
const { pick, isZh } = useLang()
const address = ref(props.initialPage)
const html = ref('')
const state = ref('pending')
const copied = ref(false)
const manual = ref(false)
const busy = ref(false)
const codeBox = useTemplateRef<HTMLTextAreaElement>('codeBox')
async function request(verify: boolean) {
  if (busy.value) return
  busy.value = true
  try {
    const result = await $fetch('/api/listing-badge', { method: 'POST', body: { submissionId: props.submissionId, page: address.value, verify } })
    html.value = result.html
    state.value = 'state' in result ? String(result.state) : 'pending'
    if (state.value === 'verified') emit('verified')
  } catch { state.value = 'unavailable' }
  finally { busy.value = false }
}
onMounted(() => request(false))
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
  <section class="grid w-full min-w-0 max-w-xl gap-3 rounded-xl border bg-card p-4 text-left">
    <img src="/badge.svg" width="180" height="48" alt="Listed on DirTool">
    <p v-if="state === 'verified'" role="status">{{ pick('徽章已验证，产品已进入优先审核。','Badge verified. Your product is in priority review.') }}</p>
    <p v-else-if="state === 'expired' || state === 'closed'">{{ pick('本次徽章申请已关闭。','This badge request is closed.') }}</p>
    <template v-else>
      <p>{{ pick('请在以下日期前把徽章代码放在产品官网并发布。DirTool 会自动检查，你也可以在这里立即验证。','Publish the badge on your product website by the date below. We check automatically, or you can verify it here.') }}
        <strong>{{ new Date(deadline * 1000).toLocaleDateString(isZh ? 'zh-CN' : 'en-US', { timeZone: 'Asia/Shanghai' }) }}</strong>
      </p>
      <button v-if="html" type="button" class="justify-self-start rounded-lg bg-primary px-4 py-2 text-primary-foreground" @click="copy">
        {{ copied ? pick('已复制','Copied') : pick('复制徽章代码','Copy badge code') }}
      </button>
      <button v-else type="button" :disabled="busy" class="underline" @click="request(false)">{{ pick('获取安装代码','Get installation code') }}</button>
      <textarea v-if="manual" ref="codeBox" :value="html" readonly aria-label="HTML" rows="3" />
      <label class="grid gap-1 text-sm">{{ pick('安装页面','Installation page') }}
        <input v-model="address" inputmode="url" placeholder="https://" class="w-full min-w-0 rounded border p-2">
      </label>
      <button type="button" :disabled="busy || !address.trim()" class="justify-self-start font-semibold text-primary disabled:opacity-50" @click="request(true)">{{ pick('检查安装','Check installation') }}</button>
      <p v-if="state === 'missing' || state === 'unavailable'" role="status">{{ state === 'missing'
        ? pick('此页暂未检测到徽章。请确认已发布，系统会再次检查。','The badge is not visible yet. Publish your changes and we will check again.')
        : pick('暂时无法读取安装页面或代码，请检查网址后重试。','Could not load the page or code. Check the address and try again.') }}</p>
    </template>
  </section>
</template>
