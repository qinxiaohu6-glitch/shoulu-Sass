<script setup lang="ts">
import { effectiveQuote } from '~~/shared/utils/pricing-effective'

const { pick } = useLang()
const localePath = useLocalePath()
const route = useRoute()
const price = computed(() => effectiveQuote('listing', 'boost').priceLabel)
const title = computed(() => pick('提交 AI 工具或软件产品', 'Submit Your AI Tool or Software Product'))
useSeo({
  title: computed(() => `${title.value} | DirTool`),
  description: computed(() => pick(
    `在 DirTool 发布 SaaS、AI 工具或浏览器扩展。免费提交审核，或一次性支付 ${price.value}，享受即时发布与永久 dofollow 外链。`,
    `Submit your AI tool, SaaS product or browser extension to DirTool. Choose free review or pay ${price.value} once for instant publishing and a permanent dofollow backlink.`,
  )),
})
</script>

<template>
  <div class="src-page mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <header class="mb-7 max-w-3xl">
      <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">{{ title }}</h1>
      <p class="mt-3 text-base text-muted-foreground">
        {{ pick(
          '输入网址生成草稿。核对名称、简介和图标，选择免费审核或极速收录。',
          'Enter your website to draft your listing. Review the name, description and icon, then choose free review or instant publishing.',
        ) }}
      </p>
      <NuxtLink :to="{ path: localePath('/apps/submit'), query: { plan: route.query.plan } }" class="mt-3 inline-flex text-sm underline underline-offset-4">
        {{ pick('提交移动应用或 Mac 应用 →', 'Submit a mobile or Mac app →') }}
      </NuxtLink>
    </header>

    <DirectorySubmitForm />
  </div>
</template>
