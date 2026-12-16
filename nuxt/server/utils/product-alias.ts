import type { Db } from './db'

/** Resolve an old slug only when its original site is still published under a new name. */
export async function movedTo(db: Db, slug: string) {
  // Null marks an explicit withdrawal. An absent alias leaves the canonical slug intact.
  const target = await db.prepare(
    `SELECT NULL AS slug FROM tool_overrides WHERE slug=? AND (hidden=1 OR removed=1)
      UNION ALL SELECT slug FROM (
      SELECT s.slug FROM product_slug_alias a
       JOIN submissions s ON a.domain=s.domain
      WHERE a.slug=? AND s.slug<>a.slug AND s.status='approved' AND s.listing_type='website'
        AND NOT EXISTS (SELECT 1 FROM submissions WHERE slug=a.slug AND status='approved')
        AND NOT EXISTS (SELECT 1 FROM dir_tool WHERE slug=a.slug AND status='approved')
        AND NOT EXISTS (SELECT 1 FROM tool_overrides WHERE slug IN (a.slug,s.slug) AND (hidden=1 OR removed=1))
      ORDER BY s.created_at DESC LIMIT 1) LIMIT 1`,
  ).bind(slug, slug).first<{ slug: string | null }>()
  if (target?.slug === null) return null
  return target && /^[a-z0-9_-]+$/.test(target.slug) ? target.slug : ''
}
