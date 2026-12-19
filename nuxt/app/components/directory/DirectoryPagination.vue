<script setup lang="ts">
// Show three nearby pages on narrow screens and all page numbers on desktop.
const props = defineProps<{ currentPage: number; totalPages: number }>()
const emit = defineEmits<{ change: [page: number] }>()

const t = useDirectoryCopy()

const pages = computed(() =>
  Array.from({ length: Math.max(0, props.totalPages) }, (_, index) => index + 1),
)
const firstMobilePage = computed(() => Math.max(1, Math.min(props.currentPage - 1, props.totalPages - 2)))
</script>

<template>
  <nav v-if="totalPages > 1" class="mt-10 flex max-w-full flex-wrap items-center justify-center gap-1.5">
    <button
      type="button"
      :disabled="currentPage <= 1"
      class="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium transition hover:border-primary/40 hover:bg-secondary/50 disabled:pointer-events-none disabled:opacity-40"
      @click="emit('change', currentPage - 1)"
    >
      <Icon name="chevron-left" :size="14" />
      <span class="sr-only sm:not-sr-only">{{ t('directory.previous') }}</span>
    </button>

    <button
      v-for="page in pages"
      :key="page"
      type="button"
      :aria-current="page === currentPage ? 'page' : undefined"
      class="h-9 w-9 items-center justify-center rounded-lg text-xs font-medium transition"
      :class="[
        page >= firstMobilePage && page < firstMobilePage + 3 ? 'inline-flex' : 'hidden sm:inline-flex',
        page === currentPage
          ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
          : 'border border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/50'
      ]"
      @click="emit('change', page)"
    >
      {{ page }}
    </button>

    <button
      type="button"
      :disabled="currentPage >= totalPages"
      class="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium transition hover:border-primary/40 hover:bg-secondary/50 disabled:pointer-events-none disabled:opacity-40"
      @click="emit('change', currentPage + 1)"
    >
      <span class="sr-only sm:not-sr-only">{{ t('directory.next') }}</span>
      <Icon name="chevron-right" :size="14" />
    </button>
  </nav>
</template>
