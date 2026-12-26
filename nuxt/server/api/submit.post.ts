/**
 * POST /api/submit — the submit wizard's only write.
 *
 * Returns 201 with the record the submitter is allowed to see, plus `next`
 * telling the form which screen to show: `review` for a free listing, `paid`
 * for anything that has to wait on an operator confirming the money. The
 * queue position is the honest answer — saying "published" when a human still
 * has to look at it is how a directory loses trust on day one.
 */

import type { H3Event } from 'h3'
import { useDb } from '../utils/db'
import {
  type SubmissionRow,
  createSubmission,
  getSubmission,
  PAID_PLANS,
  publicRecord,
  SubmissionError,
} from '../utils/submissions'
import { clientIp, hashIp, sendSubmitError } from '../utils/http'
import { ownerInbox, sendMail, siteUrl, submissionInboxMail, submittedMail } from '../utils/mail'
import { isHidden } from '../utils/overrides'
import { badgeSnippet, badgeContext, embedKey, verifiedBadgePage } from '../utils/listing-badge'
import { isAdmin } from '../utils/admin'
import { readSession } from '../utils/session'
import { submissionSessionOwner, payableDuplicateFor } from '~~/shared/utils/listing-desk'

// Only called for a new submission or an authenticated duplicate owned by this session.
function badgeReceipt(row: SubmissionRow) {
  const badgePending = row.intake === 'badge_pending'
  return {
    badgePending,
    badgeVerified: row.intake === 'badge',
    badgeHtml: badgePending && row.badge_key ? badgeSnippet(row.badge_key) : '',
    badgePage: badgePending ? row.badge_page : '',
  }
}

/**
 * "Already submitted" is the wrong answer when the row is this account's own
 * and still unpaid.
 *
 * That row is exactly what the visitor is trying to pay for: they came back to
 * /submit, picked a plan, pressed pay, and the only thing standing between them
 * and checkout was their own earlier attempt. Answering 409 left them with no
 * way forward on this page at all — the submission existed, so it could not be
 * created again, and the pay button only ever resubmitted.
 *
 * The decision itself lives in `payableDuplicateFor` so it can be tested
 * without a session: ownership, payment state and a fee-bearing plan.
 */
async function existingReceipt(event: H3Event, err: SubmissionError, plan: unknown) {
  if ((err.code !== 'duplicate' && err.code !== 'duplicate_app') || !err.detail) return null
  const owner = submissionSessionOwner(await readSession(event))
  if (!owner) return null

  const db = await useDb(event)
  const existing = await getSubmission(db, err.detail)
  if (existing?.status === 'approved' && !await isHidden(db, existing.slug)) {
    return { ...sendSubmitError(event, err), existing: (existing.listing_type === 'app' ? '/apps/' : '/products/') + existing.slug }
  }
  if (plan === 'free' && existing?.plan === 'free' && existing.status === 'pending' && existing.owner_sub === owner.sub) {
    setResponseStatus(event, 200)
    return { ok: true, duplicate: true, id: existing.id, created_at: existing.created_at, ...badgeReceipt(existing), next: 'review' as const }
  }
  if (plan !== 'boost' || !existing || existing.plan !== 'boost' || existing.status !== 'pending' || !payableDuplicateFor(existing, owner.sub, PAID_PLANS)) return null

  setResponseStatus(event, 200)
  return { ok: true, duplicate: true, id: existing.id, next: 'paid' as const }
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const body = await readBody(event).catch(() => null)
  if (!body || typeof body !== 'object') {
    return sendSubmitError(event, new SubmissionError('bad_payload'))
  }

  try {
    const db = await useDb(event)
    const ipHash = await hashIp(clientIp(event), event)
    // Google session is required. Anonymous createSubmission is what filled the
    // review queue with rows that never appear under /api/admin/users. Existing
    // anonymous pending rows are left as they are — this does not delete or
    // backfill them.
    const session = await readSession(event)
    const owner = submissionSessionOwner(session)
    if (!owner) throw new SubmissionError('submit_signin_required')
    if (!session?.verifiedEmail || !owner.email) throw new SubmissionError('email_unverified')
    body.email = owner.email
    const product = body.listing_type === 'app' ? body.app_stores?.[0]?.storeUrl : body.url
    const proofPage = body.badge_proof ? await verifiedBadgePage(event, body.badge_proof, owner.sub, product).catch(() => null) : null
    if (body.badge_proof && !proofPage) throw new SubmissionError('badge_missing')
    let badgeRequest
    if (proofPage || (body.plan === 'free' && body.badge_requested === true)) {
      const { product: canonical, page } = badgeContext(product, product)
      badgeRequest = { key: await embedKey(event, owner.sub, canonical), page: proofPage || (body.listing_type === 'app' ? '' : page) }
    }
    const row = await createSubmission(db, body, {
      badgeRequest, admin: isAdmin(event),
      ipHash,
      owner,
    })

    // Fire and forget: an unconfigured mailer is a no-op, and a slow one must
    // not delay the receipt the submitter is waiting for. The owner ping uses
    // the same inbox as a new ticket and is skipped when that address is unset.
    const site = siteUrl(event)
    sendMail(event, submittedMail(row, site))
    const inbox = ownerInbox(event)
    if (inbox) sendMail(event, submissionInboxMail(inbox, row, site))

    setResponseStatus(event, 201)
    return {
      ok: true,
      ...publicRecord(row),
      ...badgeReceipt(row),
      next: row.awaiting_payment ? 'paid' : 'review',
    }
  } catch (err) {
    if (err instanceof SubmissionError) {
      const receipt = await existingReceipt(event, err, body.plan).catch(() => null)
      if (receipt) return receipt
      return sendSubmitError(event, err)
    }
    console.error('[submit]', err)
    return sendSubmitError(event, new SubmissionError('internal_error'))
  }
})
