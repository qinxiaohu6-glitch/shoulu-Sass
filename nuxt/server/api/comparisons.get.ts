import { comparisonSets } from '~~/shared/content/tool-comparisons'
import { loadOverrides } from '../utils/overrides'
import { useDb } from '../utils/db'
import type { Tool } from '~~/shared/types/catalog'

export default defineEventHandler(async event => {
  const db = await useDb(event)
  const [publications, overrides] = await Promise.all([
    db.prepare("SELECT slug, name AS name_en, url FROM submissions WHERE status='approved' AND listing_type='website'")
      .all<Pick<Tool, 'slug' | 'name_en' | 'url'>>(),
    loadOverrides(db),
  ])
  return comparisonSets(publications.results.filter(t => !overrides.hidden.includes(t.slug)))
})
