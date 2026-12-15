/**
 * POST /api/payments/ad-checkout — rent a weekly placement.
 *
 * Deliberately separate from `/api/payments/checkout`: that one charges for a
 * *submission*, this one charges for a *date range*. There is no submission
 * behind an ad, so the order row carries `submission_id = ''`, `plan = 'ad'`
 * and the booking details live in `ad_booking` keyed by the same order id.
 * Everything downstream — signature check, amount check, exactly-once settle,
 * refunds — is the same path the listings use.
 *
 * The request names a slot, a length, a start Monday and the creative. It does
 * NOT name a price: `adPriceCents()` decides that from the pricing table, and
 * `isBookableMonday()` rejects any start the server did not offer. A client
 * that can name its own price or week is neither a price nor a schedule.
 *
 * Order of operations matches listing checkout: the rows are written before
 * the provider is called, so a timeout leaves evidence of the attempt.
 */

import { useDb } from '../../utils/db'
import { AdError, isAdSlot, validate } from '../../utils/ads'
import {
  bookingWindow,
  createAdBooking,
  isBookableMonday,
  setAdBookingStatus,
  slotConflict,
} from '../../utils/ad-bookings'
import { getPaymentProvider, paymentConfig, PaymentError, returnUrls } from '../../utils/payments'
import { attachSession, createOrder, newOrderId, setOrderStatus } from '../../utils/payments/orders'
import { campaignSnapshot } from '~~/shared/content/campaign'
import { AD_WEEK_OPTIONS, adPlans } from '~~/shared/content/pricing'
import { adPriceCents } from '~~/shared/content/pricing'
import { effectiveAdCents } from '~~/shared/utils/pricing-effective'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Body = {
  quoted_cents?: unknown
  slot?: unknown
  weeks?: unknown
  start?: unknown
  email?: unknown
  name?: unknown
  headline?: unknown
  url?: unknown
  logo?: unknown
}

function badRequest(reason: string, field = '', message = ''): never {
  throw createError({
    statusCode: 400,
    statusMessage: 'Bad Request',
    data: {
      reason,
      field,
      message_en: message || `Invalid ${field || 'request'}.`,
      message_zh: message || '请求参数不正确。',
    },
  })
}

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  const body = (await readBody<Body>(event).catch(() => null)) ?? {}
  const slot = String(body.slot ?? '').trim().toLowerCase()

  const provider = getPaymentProvider(event)
  if (!provider) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      data: {
        reason: 'unconfigured',
        message_en: 'Online booking is not switched on yet — contact us to reserve a week.',
        message_zh: '在线预订还没开通，请联系我们人工排期。',
      },
    })
  }

  if (!isAdSlot(slot)) badRequest('bad_slot', 'slot')

  const weeks = Number(body.weeks)
  if (!(AD_WEEK_OPTIONS as readonly number[]).includes(weeks)) badRequest('bad_weeks', 'weeks')

  const start = String(body.start ?? '').trim()
  if (!isBookableMonday(start)) badRequest('bad_start', 'start')

  const email = String(body.email ?? '').trim().toLowerCase()
  if (!EMAIL_RE.test(email) || email.length > 160) badRequest('bad_email', 'email')

  const { end } = bookingWindow(start, weeks)
  const amountCents = effectiveAdCents(slot, weeks)
  const listCents = adPriceCents(slot, weeks)
  if (!amountCents) badRequest('bad_price')
  if (body.quoted_cents !== amountCents) {
    badRequest('quote_changed', 'slot', 'Pricing changed. Refresh this page to review the new price.')
  }

  // Reuses the operator console's own validation: real dates, a window that
  // is not inverted, an http(s) target, and bounded creative text. A
  // `javascript:` URL on the homepage is an XSS payload with a budget.
  let creative
  try {
    creative = validate({ slot, name: body.name, headline: body.headline, url: body.url, logo: body.logo, start, end })
  } catch (err) {
    if (err instanceof AdError) badRequest(err.code, err.field ?? '')
    throw err
  }

  const db = await useDb(event)
  if (await slotConflict(db, slot, start, end, { email })) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      data: {
        reason: 'slot_taken',
        message_en: 'That week is already booked. Pick another week or the other position.',
        message_zh: '这一周已经订出去了，换一周或选另一个位置。',
      },
    })
  }

  const config = paymentConfig(event)
  const orderId = newOrderId()
  const urls = returnUrls(event, orderId)
  const label = adPlans.find((plan) => plan.id === slot)?.name.en ?? slot

  await createOrder(db, {
    id: orderId,
    submissionId: '',
    plan: 'ad',
    amountCents,
    currency: config.currency,
    provider: provider.id,
    buyerEmail: email,
  })
  const held = await createAdBooking(db, {
    orderId,
    slot,
    weeks,
    start,
    end,
    name: creative.name,
    headline: creative.headline,
    url: creative.url,
    logo: creative.logo,
    email,
    amountCents,
  })

  if (!held) {
    await setOrderStatus(db, orderId, 'cancelled', { note: 'slot_taken' })
    throw createError({ statusCode: 409, data: { reason: 'slot_taken', message_en: 'Choose another week.', message_zh: '该周已被预订，请换一周。' } })
  }

  try {
    const session = await provider.createCheckout({
      orderId,
      submissionId: '',
      plan: provider.id === 'waffo' ? `ad_${slot}` : 'ad',
      amountCents,
      currency: config.currency,
      email,
      description: `${label} — ${start} to ${end} (${weeks} week${weeks > 1 ? 's' : ''})`,
      successUrl: urls.successUrl,
      cancelUrl: urls.cancelUrl,
    })
    await attachSession(db, orderId, session.ref, session.url)
    return {
      ok: true,
      order: orderId,
      url: session.url,
      amount_cents: amountCents,
      list_cents: listCents,
      campaign: campaignSnapshot(),
    }
  } catch (err) {
    console.error('[payments] ad checkout failed', err)
    const badAmount = err instanceof PaymentError && err.code === 'bad_amount'
    await setOrderStatus(db, orderId, 'failed', {
      note: err instanceof Error ? err.message.slice(0, 200) : 'provider_error',
    })
    await setAdBookingStatus(db, orderId, 'cancelled')
    throw createError({
      statusCode: badAmount ? 409 : 502,
      statusMessage: badAmount ? 'Conflict' : 'Bad Gateway',
      data: {
        reason: badAmount ? 'amount_mismatch' : 'provider_error',
        message_en: badAmount
          ? 'The payment amount does not match the price on this page, so checkout was not opened.'
          : 'The payment provider did not answer. Please try again in a moment.',
        message_zh: badAmount
          ? '支付金额和页面价格不一致，已停止打开付款页。'
          : '支付服务没有响应，请稍后再试。',
      },
    })
  }
})
