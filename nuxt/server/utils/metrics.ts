import type { Db } from './db'
import { allowedMetric, submissionEvents } from '../../shared/utils/metrics.ts'
import { hourBucket } from '../../shared/utils/traffic.ts'

export async function countMetric(db: Db, kind: string, segment: string, at: Date) {
  if (kind === 'submit_flow') {
    const events = submissionEvents(segment)
    if (!events.length) return
    await db.prepare(`INSERT INTO directory_metrics (bucket, kind, segment, n)
      SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'), 1 FROM json_each(?) WHERE true
      ON CONFLICT(bucket, kind, segment) DO UPDATE SET n=n+1`).bind(hourBucket(at), JSON.stringify(events)).run()
    return
  }
  if (!allowedMetric(kind, segment)) return
  const params = [hourBucket(at), kind, segment]
  if (kind === 'product_click') {
    await db.prepare(`INSERT INTO directory_metrics (bucket,kind,segment,n)
      SELECT ?,?,?,1 WHERE EXISTS (SELECT 1 FROM submissions WHERE slug=? AND status='approved'
        UNION ALL SELECT 1 FROM dir_tool WHERE slug=? AND status='approved')
      ON CONFLICT(bucket,kind,segment) DO UPDATE SET n=n+1`).bind(...params, segment, segment).run()
    return
  }
  const ad = kind === 'ad_view' || kind === 'ad_click'
  const source = ad
    ? "SELECT ?, ?, id, 1 FROM ads WHERE id = ? AND active = 1 AND ? BETWEEN start AND COALESCE(NULLIF(end, ''), '9999-12-31')"
    : 'VALUES (?, ?, ?, 1)'
  if (ad) params.push(at.toISOString().slice(0, 10))
  await db.prepare(`INSERT INTO directory_metrics (bucket, kind, segment, n) ${source}
    ON CONFLICT(bucket, kind, segment) DO UPDATE SET n = n + 1`).bind(...params).run()
}

export async function funnel(db: Db, hours: number, at = new Date()) {
  // Use the same partial current hour as the public traffic strip.
  const since = (Math.floor(at.getTime() / 3600000) - hours + 1) * 3600
  const bucket = hourBucket(new Date(since * 1000))
  const [traffic, submissions, orders, paid, events, ads] = await Promise.all([
    db.prepare('SELECT COALESCE(SUM(views),0) AS views FROM traffic_hour WHERE bucket >= ?')
      .bind(bucket).first<{ views: number }>(),
    db.prepare('SELECT plan, listing_type, COUNT(*) AS n FROM submissions WHERE created_at >= ? GROUP BY plan, listing_type')
      .bind(since).all<{ plan: string; listing_type: string; n: number }>(),
    db.prepare("SELECT COUNT(*) AS n, COUNT(NULLIF(checkout_url, '')) AS issued FROM payment_order WHERE created_at >= ?")
      .bind(since).first<{ n: number; issued: number }>(),
    db.prepare(`SELECT currency, COUNT(*) AS n, SUM(amount_cents) AS cents FROM payment_order
      WHERE status='paid' AND paid_at >= ? GROUP BY currency`)
      .bind(since).all<{ currency: string; n: number; cents: number }>(),
    db.prepare(`SELECT kind, segment, SUM(n) AS n FROM directory_metrics WHERE bucket >= ?
      AND kind NOT IN ('ad_click','ad_view') GROUP BY kind, segment ORDER BY segment,kind`)
      .bind(bucket).all<{ kind: string; segment: string; n: number }>(),
    db.prepare(`SELECT m.segment, a.name, a.slot, SUM(CASE WHEN m.kind='ad_view' THEN n ELSE 0 END) AS views,
      SUM(CASE WHEN m.kind='ad_click' THEN n ELSE 0 END) AS clicks
      FROM directory_metrics m LEFT JOIN ads a ON m.segment=a.id
      WHERE m.bucket>=? AND m.kind IN ('ad_view','ad_click') GROUP BY m.segment,a.name,a.slot`)
      .bind(bucket).all<{ segment: string; name: string | null; slot: string | null; views: number; clicks: number }>(),
  ])
  return { since, views: traffic?.views ?? 0, submissions: submissions.results, orders: orders?.n ?? 0,
    issued: orders?.issued ?? 0, paid: paid.results, events: events.results, ads: ads.results }
}
