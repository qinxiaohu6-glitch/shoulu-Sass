import type { Db } from './db'
const listings = `SELECT s.slug,s.name FROM submissions s WHERE s.status='approved'
  UNION ALL SELECT t.slug,coalesce(nullif(tr.name,''),t.slug) FROM dir_tool t
  LEFT JOIN dir_tool_tr tr ON tr.slug=t.slug AND tr.locale='en' WHERE t.status='approved'`
export async function listedRelated(db: Db, value: string, exact = false) {
  const condition = exact ? 'p.slug=?' : 'instr(lower(p.name),lower(?))>0'
  const { results } = await db.prepare(`SELECT p.slug,min(p.name) AS name FROM (${listings}) p
    WHERE ${condition} AND NOT EXISTS (SELECT 1 FROM tool_overrides o WHERE o.slug=p.slug AND (o.hidden=1 OR o.removed=1))
    GROUP BY p.slug ORDER BY name LIMIT 8`).bind(value).all<{slug:string;name:string}>()
  return results
}
