/**
 * POST /api/payments/webhook — the provider says the money arrived.
 *
 * Three rules, in this order:
 *
 * 1. **Verify first, parse second.** The raw body is what gets signed; letting
 *    a JSON parser near it first changes the bytes and every signature fails.
 *    `readRawBody` therefore runs before anything else touches the request.
 * 2. **A bad signature is a 400, an uninteresting event is a 200.** Providers
 *    disable endpoints that error on events they do not care about, and a
 *    scanner hitting the URL must not be able to break it either.
 * 3. **Settling is idempotent.** Providers retry. `settleOrder` only moves a
 *    row out of `pending`, so the second delivery changes nothing and the
 *    listing is not published twice.
 *
 * The amount is checked against the order before publishing. A provider that
 * says $1 was paid for a $39 listing is either a currency mismatch or a
 * tampered session, and neither should put a page live.
 */

import { confirmPayment, getSubmission } from '../../utils/submissions'
import { activateAdBooking, getAdBooking, setAdBookingStatus, stopAdBooking } from '../../utils/ad-bookings'
import { activateBillboardPlacement, deactivateBillboardPlacement } from '../../utils/billboard-fulfilment'
import { useDb } from '../../utils/db'
import { classifyCharge } from '~~/shared/payments/waffo-amount'
import { getPaymentProvider } from '../../utils/payments'
import { findOrderByRef, getOrder, setOrderStatus, settleOrder } from '../../utils/payments/orders'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  const provider = getPaymentProvider(event)
  if (!provider) {
    // Nobody should be calling this. Answering like a missing route keeps the
    // endpoint from announcing that a console exists behind it.
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  const rawBody = (await readRawBody(event, 'utf8')) || ''
  const headers = getRequestHeaders(event) as Record<string, string>

  const parsed = await provider.parseWebhook(rawBody, headers)
  if (parsed === 'ignored') {
    // Authentic, but not a state change this site tracks. 200 rather than 400:
    // providers disable endpoints that reject events they consider delivered.
    return { ok: true, ignored: 'uninteresting_event' }
  }
  if (!parsed) {
    setResponseStatus(event, 400)
    return { ok: false, reason: 'bad_signature' }
  }

  const db = await useDb(event)
  const order =
    (await findOrderByRef(db, provider.id, parsed.providerRef)) ?? (await getOrder(db, parsed.orderId))

  if (!order) {
    // A real event for an order we do not have. Logged rather than 404'd: the
    // provider did its job, and retrying will not create the row.
    console.warn('[payments] webhook for unknown order', parsed.orderId, parsed.providerRef)
    return { ok: true, ignored: 'unknown_order' }
  }

  const raw = rawBody.slice(0, 20_000)
  const includesAd = order.plan === 'ad' || order.plan === 'bundle'
  // Terminal events can arrive out of order. A late failure must not remove a paid slot.
  if (order.status === 'refunded' && parsed.status !== 'refunded') return { ok: true, duplicate: true }
  if (order.status === 'paid' && parsed.status !== 'paid' && parsed.status !== 'refunded') {
    return { ok: true, duplicate: true }
  }

  if (parsed.status !== 'paid') {
    await setOrderStatus(db, order.id, parsed.status, { raw })
    // A refunded ad is not a refunded listing: the placement has to come down,
    // while the `ads` row stays as the invoice record. `stopAdBooking` flips
    // `active` rather than deleting it. Any other terminal status releases the
    // 30-minute reservation immediately — a cancelled charge must not keep a
    // week off sale for half an hour.
    if (includesAd) {
      if (parsed.status === 'refunded') {
        await stopAdBooking(db, order.id)
      } else {
        await setAdBookingStatus(db, order.id, 'cancelled')
      }
    }
    if (order.plan === 'billboard' && parsed.status === 'refunded') {
      await deactivateBillboardPlacement(db, order.id)
    }
    return { ok: true, status: parsed.status }
  }

  /**
   * The goods price has to be the order price. Tax may add a small amount on
   * top. A charge at the catalogue price (the page said $4.99 and the card
   * paid $10) is not tax, and the listing or the ad is not published. The
   * card may already have been charged; the note says to refund it.
   */
  const verdict = classifyCharge({
    orderCents: order.amount_cents,
    chargedCents: parsed.amountCents,
    currency: parsed.currency,
    orderCurrency: order.currency,
    goodsCents: parsed.goodsCents ?? null,
  })
  if (!verdict.ok) {
    if (order.status === 'paid') return { ok: true, ignored: 'already_paid' }
    await setOrderStatus(db, order.id, 'failed', {
      raw,
      note: `amount mismatch (${verdict.reason}): paid ${parsed.amountCents} ${parsed.currency}, expected ${order.amount_cents} ${order.currency}${parsed.goodsCents != null ? `, goods ${parsed.goodsCents}` : ''}. Do not fulfill. Refund the card if it was charged.`,
    })
    console.error('[payments] amount mismatch', order.id, verdict.reason, parsed.amountCents, order.amount_cents)
    // The charge did not clear at the right price, so the held week goes back
    // on sale now rather than after the reservation timeout.
    if (includesAd) {
      await setAdBookingStatus(db, order.id, 'cancelled')
    }
    // 200: this is not a delivery problem, it is a decision. Retrying would
    // only repeat it.
    return { ok: true, ignored: 'amount_mismatch' }
  }

  const { order: settled, alreadySettled } = await settleOrder(
    db,
    order.id,
    raw,
    verdict.note,
  )
  if (!settled) {
    return { ok: true, ignored: 'missing_after_settle' }
  }

  // A signed retry after a worker interruption must finish both halves.
  if (alreadySettled && !(settled.status === 'paid' && includesAd)) {
    // Normal: the provider retried, or two events for one session arrived.
    return { ok: true, duplicate: true, status: settled.status }
  }

  if (alreadySettled && (await getAdBooking(db, settled.id))?.status !== 'pending') {
    return { ok: true, duplicate: true, status: settled.status }
  }
  if (settled.plan === 'billboard') {
    const result = await activateBillboardPlacement(db, settled.id)
    if (!result.ok) {
      const note =
        result.reason === 'removed'
          ? 'PAID, BILLBOARD ALREADY REMOVED: refund or restore this order by hand'
          : 'PAID, BILLBOARD RECORD MISSING: investigate before refunding'
      await setOrderStatus(db, settled.id, 'paid', { note })
      console.error('[payments] billboard fulfilment failed', settled.id, result.reason)
      return { ok: true, status: 'paid', order: settled.id, fulfilment: result.reason }
    }
    return { ok: true, status: 'paid', order: settled.id, billboard: result.id, duplicate: result.duplicate }
  }

  /**
   * An ad order has no submission. Its money buys a date range, so publishing
   * means writing an `ads` row — not approving a listing. The conflict check
   * is repeated here (two buyers can pay for one week minutes apart); the
   * charge is still real, so the order stays `paid` and carries a note asking
   * an operator to refund or reschedule rather than pretending it delivered.
   */
  if (settled.plan === 'bundle') {
    const submission = await getSubmission(db, settled.submission_id)
    const reference = `${provider.id}:${settled.id}`
    if (!submission || submission.plan !== 'boost' ||
      (submission.paid_at ? submission.payment_ref !== reference : submission.status !== 'pending')) {
      await setOrderStatus(db, settled.id, 'paid', { note: 'PAID, BUNDLE LISTING UNAVAILABLE: review for refund' })
      await setAdBookingStatus(db, settled.id, 'conflict')
      return { ok: true, fulfilment: 'listing_conflict' }
    }
    if (!submission.paid_at) await confirmPayment(db, submission.id, reference)
  }
  if (settled.plan === 'ad' || settled.plan === 'bundle' || !settled.submission_id) {
    const result = await activateAdBooking(db, settled.id)
    if (!result.ok) {
      const note =
        result.reason === 'slot_conflict'
          ? 'PAID, WEEK ALREADY BOOKED: refund or reschedule this order by hand'
          : 'PAID, BOOKING RECORD MISSING: investigate before refunding'
      await setOrderStatus(db, settled.id, 'paid', { note })
      console.error('[payments] ad fulfilment failed', settled.id, result.reason)
      return { ok: true, status: 'paid', order: settled.id, fulfilment: result.reason }
    }
    return { ok: true, status: 'paid', order: settled.id, ad: result.adId }
  }

  const submission = await getSubmission(db, settled.submission_id)
  if (!submission) {
    console.error('[payments] settled order has no submission', settled.id, settled.submission_id)
    return { ok: true, ignored: 'missing_submission' }
  }

  // The same function the console's "mark paid & publish" button calls, so a
  // card payment and a hand-confirmed payment cannot diverge.
  await confirmPayment(db, submission.id, `${provider.id}:${settled.id}`)

  return { ok: true, status: 'paid', order: settled.id }
})
