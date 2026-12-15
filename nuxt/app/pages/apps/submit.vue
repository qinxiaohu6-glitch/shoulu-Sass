<script setup lang="ts">
import { effectiveQuote } from '~~/shared/utils/pricing-effective'

const { pick } = useLang()
const localePath = useLocalePath()
const route = useRoute()
const price = computed(() => effectiveQuote('listing', 'boost').priceLabel)
const title = computed(() => pick('提交 iOS、Android 或 macOS 应用', 'Submit Your iOS, Android or Mac App'))
useSeo({
  title: computed(() => `${title.value} | DirTool`),
  description: computed(() => pick(
    `在 DirTool 发布移动应用或 Mac 应用。免费提交审核，或一次性支付 ${price.value}，享受即时发布与永久 dofollow 外链。`,
    `Submit your App Store or Google Play listing to DirTool. Choose free review or pay ${price.value} once for instant publishing and a permanent dofollow backlink.`,
  )),
})
</script>

<template>
  <div class="src-page mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <header class="mb-7 max-w-3xl">
      <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">{{ title }}</h1>
      <p class="mt-3 text-base text-muted-foreground">
        {{ pick(
          '粘贴 App Store、Google Play 或 Mac App Store 链接。导入公开资料或手动填写，确认内容后再选择发布方式。',
          'Import your listing from the App Store, Google Play or Mac App Store. Review the details or enter them manually before you publish.',
        ) }}
      </p>
      <NuxtLink :to="{ path: localePath('/submit'), query: { plan: route.query.plan } }" class="mt-3 inline-flex text-sm underline underline-offset-4">
        {{ pick('提交网站或 SaaS 产品 →', 'Submit a website or SaaS product →') }}
      </NuxtLink>
      <NuxtLink :to="localePath('/apps')" class="ml-4 text-sm underline underline-offset-4">{{ pick('返回应用目录', 'Back to apps') }}</NuxtLink>
    </header>

    <DirectorySubmitForm listing-type="app" />
  </div>
</template>
