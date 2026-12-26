import type { Db } from './db'
import { checkInstallation } from './listing-badge'

const DAY = 86400
export interface BadgeRow {
  id: string; intake?: string; plan: string; status: string; created_at: number
  badge_page?: string; badge_key?: string; badge_missing_since?: number
}

export async function checkBadgeRow(db: Db, row: BadgeRow, now: number, inspect = checkInstallation) {
  const guard = " WHERE id=? AND plan='free' AND status IN ('pending','approved') AND intake=? AND badge_page=?"
  const args = [row.id, row.intake, row.badge_page]
  if (row.intake === 'badge_pending' && now >= row.created_at + 7 * DAY) {
    await db.prepare("UPDATE submissions SET intake='badge_expired', status='rejected', badge_next=0, updated_at=?" + guard).bind(now, ...args).run()
    return 'expired'
  }
  let installed: boolean | null = null
  try { if (row.badge_page && row.badge_key) installed = await inspect(row.badge_page, row.badge_key) } catch { /* retry transport failures */ }
  if (installed) {
    await db.prepare("UPDATE submissions SET intake='badge',link_follow='dofollow',badge_missing_since=0,badge_next=?" + guard).bind(now + DAY, ...args).run()
    return 'verified'
  }
  const missing = installed === false && row.intake === 'badge' ? row.badge_missing_since || now : row.badge_missing_since || 0
  await db.prepare("UPDATE submissions SET badge_next=?,badge_missing_since=?,link_follow=CASE WHEN ? THEN 'nofollow' ELSE link_follow END" + guard)
    .bind(now + (installed === false ? 6 * 3600 : 3600), missing, installed === false && missing > 0 && now - missing >= 3 * DAY ? 1 : 0, ...args).run()
  return installed === false ? 'missing' : 'unavailable'
}

export async function checkDueBadges(db: Db) {
  const now = Math.floor(Date.now() / 1000)
  const rows = await db.prepare("SELECT id,intake,plan,status,created_at,badge_page,badge_key,badge_missing_since FROM submissions WHERE badge_next>0 AND badge_next<=? AND plan='free' AND status IN ('pending','approved') ORDER BY badge_next LIMIT 6").bind(now).all<BadgeRow>()
  for (const row of rows.results) await checkBadgeRow(db, row, now)
}
