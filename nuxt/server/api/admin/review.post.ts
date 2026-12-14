/**
 * POST /api/admin/review — approve, reject, or confirm a payment.
 *
 * Three actions, two of them editorial and one financial:
 *
 *  * `approve`  — publish this one row, paid or not. An unpaid page is nofollow
 *                 unless the owner has set dofollow;
 *  * `reject`   — the record stays. A domain that was turned down must not be
 *                 able to re-submit the same thing silently;
 *  * `payment`  — money arrived. Publishes immediately and locks dofollow;
 *  * `follow`   — set nofollow or dofollow on one unpaid row. Paid rows stay
 *                 dofollow.
 */

import { isAdmin } from '../../utils/admin'
import { useDb } from '../../utils/db'
import { sendSubmitError } from '../../utils/http'
import {
  approvedMail,
  paymentConfirmedMail,
  rejectedMail,
  sendMail,
  siteUrl,
} from '../../utils/mail'
import {
  adminRecord,
  confirmPayment,
  reviewSubmission,
  setSubmissionFollow,
  SubmissionError,
} from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  if (!isAdmin(event)) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  const body = (await readBody(event).catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return sendSubmitError(event, new SubmissionError('bad_payload'))
  }

  const id = String(body.id ?? '').trim()
  const action = String(body.action ?? '').trim()
  const notes = String(body.notes ?? '')
  const ref = String(body.ref ?? '')

  const db = await useDb(event)
  try {
    const site = siteUrl(event)

    if (action === 'follow') {
      const follow = String(body.follow ?? '').trim().toLowerCase()
      if (follow !== 'dofollow' && follow !== 'nofollow') throw new SubmissionError('bad_action')
      const row = await setSubmissionFollow(db, id, follow)
      return { ok: true, item: adminRecord(row) }
    }
    if (action === 'payment') {
      const row = await confirmPayment(db, id, ref)
      // Confirming payment must not clear tool_overrides.hidden. Hide is not
      // "unpublished in the queue": an explicit hide stays hidden even when
      // someone confirms the money again. Restore lives on the tools page.
      // The buyer's receipt is the one message that is never optional in
      // spirit — they paid, so "it is live" has to reach them.
      sendMail(event, paymentConfirmedMail(row, site))
      return { ok: true, item: adminRecord(row) }
    }
    if (action !== 'approve' && action !== 'reject') {
      throw new SubmissionError('bad_action')
    }
    const row = await reviewSubmission(db, id, action, notes)
    // Approving must not clear tool_overrides.hidden. A first-time approve of
    // a pending row still goes live, because nothing has hidden it. Clicking
    // approve again on a listing that was hidden after it went live leaves
    // the hide in place. Reject still only changes the submission row.
    sendMail(event, action === 'approve' ? approvedMail(row, site) : rejectedMail(row, notes, site))
    return { ok: true, item: adminRecord(row) }
  } catch (err) {
    if (err instanceof SubmissionError) return sendSubmitError(event, err)
    throw err
  }
})
