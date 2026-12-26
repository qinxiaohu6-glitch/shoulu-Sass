import { badgeSnippet } from '../shared/utils/badge-snippet.ts'

const origin = 'https://dirtool.com'
const day = 86400
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const label = value => value.replace(/\p{Cc}/gu, ' ').trim().slice(0, 140)

export function compose(kind, row, env, now) {
  if (!row) return
  const zh = row.mail_locale === 'zh' || kind === 'owner' || kind === 'ticket'
  const pick = (cn, en) => zh ? cn : en
  const base = origin + pick('/zh', '')
  const owner = env.NUXT_MAIL_REPLY_TO
  const app = row.listing_type === 'app'
  const page = base + (app ? '/apps/' : '/products/') + encodeURIComponent(row.slug)
  const name = label(row.name || row.title || 'DirTool')
  const actions = []
  const track = () => actions.push([pick('查看我的提交', 'My submissions'), base + '/settings/submissions'])
  let to = row.owner_email || row.email
  let subject, body, code
  if (kind === 'owner') {
    to = owner
    subject = '收到新投稿 · ' + name
    body = [row.domain, row.plan, row.intake].join(' · ')
    actions.push(['查看投稿', origin + '/admin/submissions'])
  } else if (kind === 'ticket' || kind === 'reply') {
    const staff = kind === 'ticket'
    to = staff ? owner : row.user_email
    subject = (staff ? '新工单 · ' : pick('工单有新回复 · ', 'New reply · ')) + name
    body = staff ? '请登录后台查看工单。' : pick('DirTool 已回复你的工单。', 'DirTool has replied to your request.')
    actions.push([pick('查看工单', 'Read thread'), base + (staff ? '/admin' : '/settings') + '/tickets?id=' + encodeURIComponent(row.id)])
  } else if (kind === 'approved' || kind === 'paid') {
    if (row.status !== 'approved' || row.hidden) return
    subject = pick(name + ' 已在 DirTool 上线', name + ' is live on DirTool')
    body = (kind === 'paid' ? pick('已确认付款。', 'Payment confirmed. ') : '') +
      pick('你的产品页已发布。可以将它分享给用户，如需更正信息，请直接回复此邮件。',
        'Your listing is live. Share it with your audience or reply to request a correction.')
    actions.push([pick('查看产品页', 'View listing'), page], [pick('分享到 X', 'Share on X'), 'https://twitter.com/intent/tweet?url=' + encodeURIComponent(page)])
    if (!app) actions.push([pick('获取收录徽章', 'Get badge'), page + '#listing-badge'])
  } else if (kind === 'rejected' || kind === 'expired') {
    if (row.status !== 'rejected') return
    if (kind === 'expired') {
      subject = pick(name + ' 的徽章验证已过期', 'Badge verification expired for ' + name)
      body = pick('7 天内未能验证官网徽章，本次申请已关闭。准备好安装徽章后可重新提交。',
        'We could not verify your badge within seven days. This request has closed. You can submit again when ready.')
    } else {
      subject = pick(name + ' 未通过审核', name + ' was not approved')
      body = (row.public_reason || pick('请检查产品链接和介绍是否准确、完整。', 'Please check your link and product description for accuracy and completeness.')) +
        pick('\n\n修改后可以重新提交。如有疑问，请直接回复此邮件。', '\n\nYou can resubmit after making changes. Reply if you need help.')
    }
    actions.push([pick('重新提交', 'Resubmit'), base + '/submit'])
  } else if (kind === 'receipt' || kind === 'reminder') {
    if (row.status !== 'pending') return
    const badge = row.intake === 'badge_pending'
    if (kind === 'reminder' && !badge) return
    subject = pick('已收到 ' + name + ' 的投稿', 'We received ' + name)
    if (badge) {
      const deadline = row.created_at + 7 * day
      if (now >= deadline) return
      if (kind === 'reminder') subject = pick(name + ' 的徽章验证即将到期', 'Badge deadline approaching for ' + name)
      const date = new Date(deadline * 1000).toISOString().slice(0,16).replace('T',' ') + ' UTC'
      body = pick('请在 ' + date + ' 前将以下代码添加到官网首页并发布。系统会自动检查，符合条件的产品通过验证后自动上线，其他产品转入优先审核。请长期保留徽章。',
        'Publish this code on your website homepage by ' + date + '. We check automatically. Eligible products go live after verification. Others receive priority review. Keep the badge installed.')
      if (/^[a-f0-9]{24}$/.test(row.badge_key)) code = badgeSnippet(row.badge_key)
    } else {
      body = row.awaiting_payment
        ? pick('正在等待付款，确认收款后会自动发布。', 'Your listing will go live once payment is confirmed.')
        : pick('已加入审核队列，审核完成后我们会发邮件通知你。', 'Your listing is in review. We will email you the decision.')
    }
    track()
  } else return

  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to || '')) return
  const text = [subject, body, code, ...actions.map(([title, url]) => title + '  ' + url), 'DirTool'].filter(Boolean).join('\n\n')
  const html = `<!doctype html><html lang="${pick('zh-CN','en')}"><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="margin:0;background:#f6f4f1;padding:24px 12px;color:#251f1b;font:16px/1.65 Arial,sans-serif">
<div style="max-width:520px;margin:auto;background:white;border:1px solid #e6ded7;border-radius:18px;padding:24px;overflow-wrap:anywhere">
<img width="34" height="34" style="vertical-align:middle;border-radius:8px" alt="" src="${origin}/apple-touch-icon.png"> <b style="font-size:20px;vertical-align:middle">DirTool</b>
<h1 style="font-size:23px;line-height:1.35;margin:24px 0 12px">${escape(subject)}</h1>
<p style="color:#554d46">${escape(body).replaceAll('\n','<br>')}</p>
${code ? '<div style="padding:14px;background:#f6f4f1;border-radius:10px;font:13px/1.5 monospace;word-break:break-all">' + escape(code) + '</div>' : ''}
${actions.map(([title,url],i) => `<a style="display:inline-block;margin:12px 12px 0 0;color:#b23c0b;${i ? '' : 'background:#bd410c;color:white;padding:10px 18px;border-radius:22px;text-decoration:none'}" href="${escape(url)}">${title}</a>`).join('')}
</div></body></html>`
  return { from: env.NUXT_MAIL_FROM, to: [to], reply_to: owner, subject, text, html }
}

async function source(db, job) {
  if (job.kind === 'ticket' || job.kind === 'reply') {
    return db.prepare('SELECT t.id,t.title,t.user_email FROM ticket_message m JOIN ticket t ON m.ticket_id=t.id WHERE m.id=?').bind(job.ref).first()
  }
  return db.prepare(`SELECT s.slug,s.name,s.domain,s.owner_email,s.email,s.listing_type,s.plan,s.status,s.intake,
    s.badge_key,s.created_at,s.mail_locale,s.public_reason,s.awaiting_payment,(o.hidden OR o.removed) hidden
    FROM submissions s LEFT JOIN tool_overrides o ON o.slug=s.slug WHERE s.id=?`).bind(job.ref).first()
}

// Claim one row at a time. A crashed job becomes available again after two minutes.
export async function drain(env, now, send = fetch) {
  if (!env.NUXT_MAIL_API_KEY || !env.NUXT_MAIL_FROM || !env.NUXT_MAIL_REPLY_TO) return
  const db = env.DB
  for (let i = 0; i < 4; i++) {
    const job = await db.prepare(`UPDATE mail_outbox SET due=?, attempts=attempts+1, started=coalesce(started,?)
      WHERE id=(SELECT id FROM mail_outbox WHERE state='pending' AND due<=? ORDER BY due,id LIMIT 1)
      RETURNING *`).bind(now + 120, now, now).first()
    if (!job) break
    let state = 'skipped', result = 'obsolete', due = now
    if (now - job.started >= 23 * 3600) {
      state = 'failed'
      result = 'retry_window'
    } else {
      const message = compose(job.kind, await source(db, job), env, now)
      if (message) {
        let status = 0
        try {
          const response = await send('https://api.resend.com/emails', {
            method: 'POST', signal: AbortSignal.timeout(5000),
            headers: { Authorization: 'Bearer ' + env.NUXT_MAIL_API_KEY, 'Content-Type': 'application/json',
              'Idempotency-Key': 'dirtool/mail/' + job.id + '/' + job.started },
            body: JSON.stringify(message),
          })
          status = response.status
          if (response.ok) {
            const { id } = await response.json()
            if (id) { state = 'sent'; result = id }
          }
        } catch { /* unknown delivery, retry with the same provider key */ }
        if (state !== 'sent') {
          result = String(status || 'transport')
          const retry = !status || status >= 500 || [408,409,429].includes(status) || status < 300
          state = retry && job.attempts < 9 ? 'pending' : 'failed'
          due += Math.min(14400, 300 * 2 ** (job.attempts - 1))
        }
      }
    }
    await db.prepare('UPDATE mail_outbox SET state=?,result=?,due=?,finished=? WHERE id=? AND attempts=? AND state=\'pending\'')
      .bind(state, result, due, state === 'pending' ? null : now, job.id, job.attempts).run()
    if (state === 'failed') console.error('mail failed', job.id, job.kind, result)
    if (state === 'pending' || ['401','403'].includes(result)) break
    if (state === 'sent' && i < 3) await new Promise(resolve => setTimeout(resolve, 550))
  }
}

export default {
  async scheduled(event, env) {
    await drain(env, Math.floor(event.scheduledTime / 1000))
  },
}
