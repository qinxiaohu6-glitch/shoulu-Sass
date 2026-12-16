<script setup lang="ts">
import { toolTopics } from '~~/shared/content/tool-comparisons'
const route = useRoute()
const slug = computed(() => String(route.params.platform || ''))
</script>

<template>
  <ToolComparison v-if="toolTopics.has(slug)" :key="slug" :slug="slug" />
  <LaunchPlatformComparison v-else :key="slug" />
</template>
