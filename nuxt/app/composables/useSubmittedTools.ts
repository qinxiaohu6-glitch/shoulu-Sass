import type { ComputedRef } from 'vue'
import type { LocalizedTool, Tool } from '~~/shared/types/catalog'

/**
 * Published submissions and editor-only listings, without review bodies.
 *
 * Fetched once per navigation and shared through the payload, so the homepage,
 * the listing and a category page never pay for the same query twice. Callers
 * `await` it so the server renders the full list — a listing that fills in
 * after hydration would shift the page and hide the newest entry from a
 * crawler.
 *
 * `server: false` + `immediate: false` is the "only when someone asks" mode:
 * the search dialog uses it so the header costs nothing until it is opened.
 */
export async function useSubmittedTools(
  opts: { category?: ComputedRef<string>; key?: string; server?: boolean; immediate?: boolean } = {},
): Promise<ComputedRef<LocalizedTool[]>> {
  const { lang } = useLang()

  // Relative `$fetch` cannot resolve on Workers — see `overrides.server.ts`.
  // Without this the directory would quietly render as catalogue-only on the
  // live site while looking complete locally.
  const requestFetch = useRequestFetch()

  const { data, error } = await useAsyncData<Tool[]>(
    opts.category ? computed(() => 'category-cards:' + opts.category!.value) : opts.key ?? 'submitted-tools',
    async () => {
      try {
        const filter = opts.category ? '&category=' + encodeURIComponent(opts.category.value) : ''
        const res = await requestFetch<{ ok: boolean; tools?: Tool[] }>('/api/tools?view=cards' + filter)
        return res?.tools ?? []
      } catch {
        // Do not let crawlers index an empty directory during a database outage.
        if (import.meta.server) {
          throw createError({ statusCode: 503, statusMessage: 'Directory temporarily unavailable' })
        }
        return []
      }
    },
    {
      default: () => [],
      server: opts.server ?? true,
      immediate: opts.immediate ?? true,
    },
  )

  if (import.meta.server && error.value) throw error.value
  return computed(() => (data.value ?? []).map((tool) => localizeTool(tool, lang.value)))
}
