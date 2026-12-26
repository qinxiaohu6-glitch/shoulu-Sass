import type { Db } from './db'
import { inspectInstallation, riskyListing } from './listing-badge'
import type { SubmissionRow } from './submissions'
import { LONG_MIN, NAME_MIN, SHORT_MIN } from '~~/shared/utils/submit-limits'

const DAY = 86400
export interface BadgeRow {
  id: string; intake?: string; plan: string; status: string; created_at: number
  badge_page?: string; badge_key?: string; badge_missing_since?: number
}

type Notify = (row: SubmissionRow) => void

// Only the verified-session submission handler can create a badge request.
// Never infer ownership of a store listing from a badge on an unrelated site.
function eligible(row: SubmissionRow) {
  if (row.listing_type !== 'website' || !row.owner_sub || !row.owner_email
    || row.email.toLowerCase() !== row.owner_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)
    || !/^[0-9a-f]{24}$/.test(row.badge_key || '') || !row.logo || !row.category
    || row.name.trim().length < NAME_MIN || row.short.trim().length < SHORT_MIN || row.long_desc.trim().length < LONG_MIN
    || !URL.canParse(row.url) || !URL.canParse(row.badge_page || '')) return false
  for (const url of [new URL(row.url), new URL(row.badge_page!)]) {
    if (url.protocol !== 'https:' || url.hostname.replace(/^www\./, '') !== row.domain
      || url.username || url.password || url.port || url.search || url.pathname !== '/') return false
  }
  const copy = [row.name, row.short, row.long_desc, row.maker, row.tags, row.domain, row.publisher_details, row.detail_en, row.detail_zh].join(' ')
  return !riskyListing.test(copy.replace(/[-_]/g, ' ')) && !/(.)\1{15}|<script|javascript:/i.test(copy)
}

async function currentState(db: Db, id: string) {
  const item = await db.prepare('SELECT status,intake FROM submissions WHERE id=?').bind(id).first<BadgeRow>()
  if (item?.intake === 'badge' && item.status !== 'rejected') return item.status === 'approved' ? 'published' : 'verified'
  return item?.status === 'pending' ? 'pending' : 'closed'
}

export async function checkBadgeRow(db: Db, row: BadgeRow, now: number, inspect = inspectInstallation, notify?: Notify) {
  const pending = row.intake === 'badge_pending'
  if (row.plan !== 'free' || (!pending && row.intake !== 'badge')) return 'closed'
  if (row.status !== 'pending' && (pending || row.status !== 'approved')) return 'closed'
  const guard = " WHERE id=? AND plan='free' AND status=? AND intake=? AND badge_page=? AND badge_key=?"
  const args = [row.id, row.status, row.intake, row.badge_page || '', row.badge_key || '']
  if (pending && now >= row.created_at + 7 * DAY) {
    const result = await db.prepare("UPDATE submissions SET intake='badge_expired', status='rejected', badge_next=0, updated_at=?" + guard).bind(now, ...args).run()
    return result.changes ? 'expired' : currentState(db, row.id)
  }
  let installed: boolean | 'review' | null = null
  try { if (row.badge_page && row.badge_key) installed = await inspect(row.badge_page, row.badge_key) } catch { /* retry transport failures */ }
  if (installed) {
    const verify = "UPDATE submissions SET intake='badge',link_follow='dofollow',badge_missing_since=0,badge_next=?"
    // Only the first successful installation can promote a listing. A manual hold
    // stays pending on every later link check. Concurrent checks share this CAS.
    if (pending && installed === true) {
      const item = await db.prepare('SELECT * FROM submissions' + guard).bind(...args).first<SubmissionRow>()
      if (!item) return currentState(db, row.id)
      if (eligible(item)) {
        const result = await db.prepare(verify + ", status='approved',reviewed_at=?,updated_at=?,reviewer='badge-auto'" + guard + `
          AND updated_at=? AND url=? AND domain=? AND owner_email=? AND owner_sub=?
          AND reviewed_at IS NULL AND reviewer='' AND notes='' AND awaiting_payment=0 AND paid_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM tool_overrides WHERE slug=submissions.slug AND (hidden OR removed))
          AND NOT EXISTS (SELECT 1 FROM submissions other WHERE other.domain=submissions.domain AND other.id<>submissions.id)
          AND NOT EXISTS (SELECT 1 FROM dir_tool t WHERE t.slug=submissions.slug
            OR lower(t.url) LIKE '%://' || submissions.domain || '/%'
            OR lower(t.url) LIKE '%://www.' || submissions.domain || '/%'
            OR lower(t.url) IN ('https://' || submissions.domain, 'https://www.' || submissions.domain,
                               'http://' || submissions.domain, 'http://www.' || submissions.domain))`)
          .bind(now + DAY, now, now, ...args, item.updated_at, item.url, item.domain, item.owner_email, item.owner_sub).run()
        // The primary key matches at most one submission. D1 can include
        // the directory_revision trigger's write in meta.changes as well.
        if (result.changes > 0) {
          try { notify?.(item) } catch { console.error('[badge] approval email unavailable') }
          return 'published'
        }
      }
    }
    const result = await db.prepare(verify + guard).bind(now + DAY, ...args).run()
    if (!result.changes) return currentState(db, row.id)
    return row.status === 'approved' ? 'published' : 'verified'
  }
  const missing = installed === false && row.intake === 'badge' ? row.badge_missing_since || now : row.badge_missing_since || 0
  const result = await db.prepare("UPDATE submissions SET badge_next=?,badge_missing_since=?,link_follow=CASE WHEN ? THEN 'nofollow' ELSE link_follow END" + guard)
    .bind(now + (installed === false ? 6 * 3600 : 3600), missing, installed === false && missing > 0 && now - missing >= 3 * DAY ? 1 : 0, ...args).run()
  if (!result.changes) return currentState(db, row.id)
  return installed === false ? 'missing' : 'unavailable'
}

export async function checkDueBadges(db: Db, notify?: Notify) {
  const now = Math.floor(Date.now() / 1000)
  const rows = await db.prepare("SELECT id,intake,plan,status,created_at,badge_page,badge_key,badge_missing_since FROM submissions WHERE badge_next>0 AND badge_next<=? AND plan='free' AND status IN ('pending','approved') ORDER BY badge_next LIMIT 6").bind(now).all<BadgeRow>()
  for (const row of rows.results) {
    try { await checkBadgeRow(db, row, now, inspectInstallation, notify) }
    catch { console.error('[badge] scheduled check failed', row.id) }
  }
}
