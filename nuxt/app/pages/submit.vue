<script setup lang="ts">
import { effectiveQuote } from '~~/shared/utils/pricing-effective'

const { pick } = useLang()
const price = computed(() => effectiveQuote('listing', 'boost').priceLabel)
const title = computed(() => pick('提交你的创业项目或 AI 工具', 'Submit Your AI Tool or Software Product'))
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
    <DirectorySubmitForm>
      <template #heading>
        <header class="mb-5">
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">{{ title }}</h1>
          <p class="mt-3 text-base leading-relaxed text-muted-foreground">
            {{ pick('每天开放 10 个普通免费名额。免费审核预计 7–15 天，徽章验证通过后，符合条件的网站自动上线，其余优先人工审核。一次性支付 '+price+'，付款确认后直接发布。','Ten free places per day. Standard review takes 7–15 days. Eligible websites publish automatically after badge verification. Others get priority review. Pay '+price+' once to publish on payment confirmation.') }}
          </p>
        </header>
      </template>
      <template #link-help>
        {{ pick(
          '粘贴产品官网或应用商店链接。DirTool 会自动识别类型、检查是否已收录，并填写公开资料。',
          'Paste your website or app store link. We check for an existing listing and fill in the product details for you.',
        ) }}
      </template>
    </DirectorySubmitForm>
  </div>
</template>
