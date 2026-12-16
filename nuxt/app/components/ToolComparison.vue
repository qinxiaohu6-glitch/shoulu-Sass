<script setup lang="ts">
import { breadcrumbSchema, faqPageSchema, itemListSchema, schemaJson } from '~~/shared/utils/schema'
const props = defineProps<{ slug: string }>()
const { data, error } = await useFetch('/api/comparisons')
if (error.value) throw createError({ statusCode: 503, statusMessage: 'Comparison unavailable', fatal: true })
const match = data.value?.find(c => c.subject.slug === props.slug)
if (!match) throw createError({ statusCode: 404, statusMessage: 'Comparison unavailable', fatal: true })
const { subject, intro, rows } = match
const year = new Date().getUTCFullYear()
const title = `Best ${subject.name} Alternatives in ${year}`
const free = rows.find(item => item.model.startsWith('Free') || /free|daily/i.test(item.allowance))
const considerations: Record<string, string> = {
  'audio-cleaner': 'Use a clip with a pause and a spoken sentence. Listen for lost syllables and background hiss at the same playback volume.',
  'removevideobg': 'Test hair, motion blur and fine edges over both a dark and a light background. Verify that the exported file keeps its transparency in your editor.',
  'ai-meme-video': 'Try a single source photo. Check the cost at your required resolution and inspect the exported clip for branding or disclosures.',
  'nano-banana-3': 'Reuse a single reference image. Compare how well each edit preserves the subject, then check the export dimensions and remaining credits.',
}
const questions = [
  {
    question: `What is the best free alternative to ${subject.name}?`,
    answer: free ? `For ${free.benefit.toLowerCase()}, try ${free.name}. The table lists the introductory terms. Confirm the export limits before starting a full project.`
      : 'We could not verify a completely free option for this task. Compare the starting allowances in the table before signing up.',
  },
  { question: 'How should I compare the results?', answer: considerations[props.slug] || intro },
]
useSeo({ title: title + ' | DirTool', description: intro + ' Compare ' + rows.map(t => t.name).join(', ') + '.', zhTwin: false })
useHead({ script: [
  itemListSchema(title, rows.map(t => ({ name: t.name, path: '/products/' + t.slug }))),
  breadcrumbSchema([{ name: 'Alternatives', path: '/alternatives' }, { name: title, path: '/alternatives/' + subject.slug }]),
  faqPageSchema(questions),
].map(block => ({ type: 'application/ld+json', innerHTML: schemaJson(block) })) })
</script>

<template>
  <article class="mx-auto max-w-4xl min-w-0 px-5 py-10">
    <NuxtLink class="text-sm text-muted-foreground" to="/alternatives">← All comparisons</NuxtLink>
    <h1 class="mt-6 text-3xl font-bold tracking-tight">{{ title }}</h1>
    <p class="mt-3 leading-7">{{ intro }}</p>
    <NuxtLink class="mt-3 inline-block underline" :to="'/products/' + subject.slug">Review {{ subject.name }} →</NuxtLink>
    <h2 class="mt-10 text-xl font-semibold">Compare at a glance</h2>
    <div class="mt-4 overflow-x-auto rounded-xl border">
      <table class="w-full min-w-[570px] text-left text-sm">
        <thead class="bg-muted"><tr><th>Product</th><th>Best for</th><th>Pricing</th><th>Free access</th></tr></thead>
        <tbody><tr v-for="t in rows" :key="t.slug" class="border-t">
          <th scope="row"><NuxtLink class="underline" :to="'/products/' + t.slug">{{ t.name }}</NuxtLink></th>
          <td>{{ t.benefit }}</td><td>{{ t.model }}</td><td>{{ t.allowance }}</td>
        </tr></tbody>
      </table>
    </div>
    <p class="mt-3 text-sm text-muted-foreground">Publisher terms checked on December 16, 2026. Trial credits may expire.</p>
    <h2 class="mt-9 text-xl font-semibold">Which tool fits your workflow?</h2>
    <section v-for="t in rows" :key="t.slug" class="my-6">
      <h3 class="text-lg font-semibold"><NuxtLink :to="'/products/' + t.slug">{{ t.name }} · {{ t.benefit }} ↗</NuxtLink></h3>
      <p class="mt-2 leading-7">{{ t.analysis }}</p>
    </section>
    <h2 class="mt-9 text-xl font-semibold">Frequently asked questions</h2>
    <details v-for="q in questions" :key="q.question" class="border-b py-4">
      <summary class="cursor-pointer font-medium">{{ q.question }}</summary>
      <p class="pt-2 leading-7">{{ q.answer }}</p>
    </details>
  </article>
</template>

<style scoped>
th, td { padding: 14px; vertical-align: top; }
</style>
