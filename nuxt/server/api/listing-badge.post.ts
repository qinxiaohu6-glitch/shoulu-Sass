import { useDb } from '../utils/db'
import { getSubmission } from '../utils/submissions'
import { checkBadgeRow } from '../utils/badge-review'
import { approvedMail, sendMail, siteUrl } from '../utils/mail'
import { readSession } from '../utils/session'
import { badgeSnippet, badgeContext, badgeProof, checkInstallation, embedKey } from '../utils/listing-badge'

export default defineEventHandler(async event => {
  setHeader(event, 'cache-control', 'no-store')
  const me = await readSession(event)
  if (!me?.verifiedEmail) throw createError({ statusCode: 401, statusMessage: 'Sign in to verify a badge' })
  const body = await readBody(event)
  if (body?.submissionId) {
    const db = await useDb(event)
    const row = await getSubmission(db, String(body.submissionId))
    if (!row || row.owner_sub !== me.sub) throw createError({ statusCode: 404 })
    const slug = row.slug
    if (row.plan !== 'free' || row.intake !== 'badge_pending' || row.status !== 'pending') {
      const state = row.intake === 'badge' && row.status !== 'rejected' ? (row.status === 'approved' ? 'published' : 'verified') : 'closed'
      return { html: '', proof: '', state, slug }
    }
    const html = badgeSnippet(row.badge_key || '')
    if (body.verify !== true) return { html, proof: '', state: 'pending' }
    let page: string
    try { page = badgeContext(row.url, body.page).page }
    catch { throw createError({ statusCode: 422, statusMessage: 'Check the installation URL' }) }
    if (page !== row.badge_page) {
      await db.prepare("UPDATE submissions SET badge_page=? WHERE id=? AND intake='badge_pending' AND status='pending'").bind(page,row.id).run()
    }
    const state = await checkBadgeRow(db, { ...row, badge_page: page }, Math.floor(Date.now()/1000), undefined,
      item => sendMail(event, approvedMail(item, siteUrl(event))))
    return { html, proof: '', state, slug }
  }
  try {
    const { product, page } = badgeContext(body.product, body.page)
    const key = await embedKey(event, me.sub, product)
    const html = badgeSnippet(key)
    const proof = body.verify === true && await checkInstallation(page, key) ? await badgeProof(event, me.sub, product, page) : ''
    return { html, proof }
  } catch { throw createError({ statusCode: 422, statusMessage: 'Check the public installation URL' }) }
})
