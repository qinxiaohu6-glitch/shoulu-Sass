<script setup lang="ts">
/**
 * "Top picks" rail block — the open UTC week's board, not the directory's
 * paid/featured order and not the build-time catalogue votes.
 *
 * Paid listings keep the leading ranks. A listing the owner approved by
 * hand cannot pass them. Votes order each group.
 */
import { sortWeeklyPlacement } from '~~/shared/utils/board-listing'

const props = withDefaults(
  defineProps<{ limit?: number; title?: string }>(),
  { limit: 5 },
)

const { lang, pick } = useLang()
const localePath = useLocalePath()
const overrides = useOverrides()
const submitted = await useSubmittedTools()
const boardData = await useBoardData()

const directory = computed(() =>
  mergeDirectory(orderedTools(lang.value, overrides.value), submitted.value, overrides.value),
)

const rows = computed(() => {
  const bySlug = new Map(directory.value.map((tool) => [tool.slug, tool]))
  const present = []
  for (const row of boardData.value.current?.ranking ?? []) {
    if (!(Number(row.votes) > 0)) continue
    const tool = bySlug.get(row.slug)
    if (!tool) continue
    present.push({ row, tool })
  }
  return sortWeeklyPlacement(present, (item, index) => ({
    slug: item.tool.slug,
    paid: Boolean(item.tool.is_paid),
    votes: Number(item.row.votes) || 0,
    priorRank: item.row.rank,
    order: index,
  }))
    .slice(0, props.limit)
    .map((item, index) => ({
      rank: index + 1,
      votes: item.row.votes,
      tool: item.tool,
    }))
})
</script>

<template>
  <section>
    <div class="section-head section-head--stack">
      <div class="section-head__title">
        <h2>{{ title || pick('本周热门', 'Top picks') }}</h2>
      </div>
    </div>
    <p class="rail-sub">{{ pick('付费在前，同组按本周票数', 'Paid first, then votes this week') }}</p>

    <ol class="rail-list">
      <li v-for="row in rows" :key="row.tool?.slug || row.rank">
        <NuxtLink v-if="row.tool" class="rail-item" :to="localePath(`/products/${row.tool.slug}`)">
          <span class="rail-item__rank" :class="{ 'is-top': row.rank <= 3 }">{{ row.rank }}</span>
          <span class="tool-icon" style="width: 32px; height: 32px">
            <ToolLogo :logo="row.tool.logo" :name="row.tool.name" :size="32" decorative />
          </span>
          <span class="rail-item__body">
            <p>{{ row.tool.name }}</p>
            <p>{{ row.votes }} {{ pick('票', 'votes') }}</p>
          </span>
        </NuxtLink>
      </li>
    </ol>
  </section>
</template>
