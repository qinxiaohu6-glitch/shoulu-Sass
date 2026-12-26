<script setup lang="ts">
const props = defineProps<{ submissionId: string; initialPage: string; initialHtml?: string; deadline: number }>()
const emit = defineEmits<{ verified: [] }>()
const { pick, isZh } = useLang()
const localePath = useLocalePath()
const publishedSlug = ref('')
const address = ref(props.initialPage)
const html = ref(props.initialHtml || '')
const state = ref('pending')
const copied = ref(false)
const manualCopy = ref(false)
const busy = ref(false)
const codeBox = useTemplateRef<HTMLTextAreaElement>('codeBox')
async function request(verify: boolean) {
  if (busy.value) return
  busy.value = true
  try {
    const result = await $fetch('/api/listing-badge', { method: 'POST', body: { submissionId: props.submissionId, page: address.value, verify } })
    html.value = result.html
    state.value = 'state' in result ? String(result.state) : 'pending'
    if (state.value === 'published' && 'slug' in result) publishedSlug.value = String(result.slug)
    if (state.value === 'verified' || state.value === 'published') emit('verified')
  } catch { state.value = 'unavailable' }
  finally { busy.value = false }
}
onMounted(() => { if (!html.value) void request(false) })
async function copy() {
  try { await navigator.clipboard.writeText(html.value); copied.value = true }
  catch {
    codeBox.value?.select()
    manualCopy.value = true
  }
}
</script>
<template>
  <section class="grid w-full min-w-0 max-w-xl gap-3 rounded-xl border bg-card p-4 text-left">
    <img class="max-w-full" src="/badge.svg" width="180" height="48" alt="Listed on DirTool">
    <p v-if="state === 'published'" role="status" class="grid gap-2">
      {{ pick('徽章验证通过，产品已上线。','Badge verified. Your product is live.') }}
      <NuxtLink v-if="publishedSlug" :to="localePath('/products/' + publishedSlug)" class="font-semibold text-primary underline">
        {{ pick('查看产品页','View product page') }} →
      </NuxtLink>
    </p>
    <p v-else-if="state === 'verified'" role="status">{{ pick('徽章已验证，产品已进入人工优先审核。','Badge verified. Your product is in priority review by our team.') }}</p>
    <p v-else-if="state === 'expired' || state === 'closed'">{{ pick('本次徽章申请已关闭。','This badge request is closed.') }}</p>
    <template v-else>
      <p class="text-sm leading-relaxed">{{ pick('复制下方 HTML，粘贴到产品官网首页或页脚并发布。我们会自动检查，也可以发布后立即验证。','Copy this HTML into your homepage or footer and publish it. We check automatically, or you can verify it right away.') }}</p>
      <p class="text-sm font-semibold">{{ pick('安装截止（北京时间）','Install by (Beijing time)') }}
        {{ new Date(deadline * 1000).toLocaleString(isZh ? 'zh-CN' : 'en-US', { timeZone:'Asia/Shanghai', dateStyle:'medium', timeStyle:'short' }) }}
      </p>
      <textarea v-if="html" ref="codeBox" :value="html" readonly aria-label="HTML" rows="5"
        class="w-full min-w-0 resize-y rounded-lg border bg-muted p-3 font-mono text-xs leading-relaxed" @focus="codeBox?.select()" />
      <button v-if="html" type="button" class="justify-self-start rounded-lg bg-primary px-4 py-2 text-primary-foreground" @click="copy">
        {{ copied ? pick('已复制','Copied') : pick('复制徽章代码','Copy badge code') }}
      </button>
      <button v-else type="button" :disabled="busy" class="underline" @click="request(false)">{{ pick('获取安装代码','Get installation code') }}</button>
      <p v-if="manualCopy && !copied" role="status" class="text-sm">{{ pick('代码已选中，请用系统复制功能复制。','Code selected. Use your device’s Copy command.') }}</p>
      <label class="grid min-w-0 gap-1 text-sm">{{ pick('安装页面','Installation page') }}
        <input v-model="address" inputmode="url" placeholder="https://" class="w-full min-w-0 rounded border p-2">
      </label>
      <button type="button" :disabled="busy || !html || !address.trim()" class="justify-self-start font-semibold text-primary disabled:opacity-50" @click="request(true)">{{ busy ? pick('正在检查…','Checking…') : pick('验证已安装的徽章','Check installation') }}</button>
      <p v-if="state === 'missing' || state === 'unavailable'" role="status">{{ state === 'missing'
        ? pick('此页暂未检测到徽章。请确认已发布，系统会再次检查。','The badge is not visible yet. Publish your changes and we will check again.')
        : pick('暂时无法读取安装页面或代码，请检查网址后重试。','Could not load the page or code. Check the address and try again.') }}</p>
    </template>
  </section>
</template>
