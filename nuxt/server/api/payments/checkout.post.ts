/**
 * POST /api/payments/checkout — start paying for one submission.
 *
 * The buyer may also opt into one specific sidebar week. Plan, amount, currency
 * and description are all read server-side: a client that can name its own
 * price is not a price, and this endpoint is reachable by anyone.
 *
 * Order of operations matters. The row is written *before* the provider is
 * called, so a provider timeout leaves evidence of the attempt instead of a
 * session that exists upstream and nowhere else. If the call fails the row is
 * marked `failed` and the submitter keeps the manual instructions.
 */

import { bundleActive, LAUNCH_BUNDLE, adPriceCents } from '~~/shared/content/pricing'
import { readSession } from '../../utils/session'
import { bookingWindow, createAdBooking, isBookableMonday, setAdBookingStatus } from '../../utils/ad-bookings'
import { validate as validateAd } from '../../utils/ads'
import { getSubmission } from '../../utils/submissions'
import { useDb } from '../../utils/db'
import { campaignSnapshot } from '~~/shared/content/campaign'
import { effectiveAmountCents, listAmountCents } from '~~/shared/utils/pricing-effective'
import { getPaymentProvider, paymentConfig, PaymentError, returnUrls } from '../../utils/payments'
import { attachSession, createOrder, newOrderId, setOrderStatus } from '../../utils/payments/orders'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  const provider = getPaymentProvider(event)
  if (!provider) {
    // No checkout URL and no email. The buyer sees the same sentence as the
    // submit form. This branch does not create an order or mark one paid.
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      data: {
        reason: 'unconfigured',
        message_en: 'Could not open the payment page — try again in a moment.',
        message_zh: '暂时打不开付款页面，请稍后再试。',
      },
    })
  }

  const body = (await readBody(event).catch(() => null)) as { submission_id?: string; bundle_start?: unknown; quoted_cents?: number } | null
  const submissionId = String(body?.submission_id || '').trim()
  if (!submissionId) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request' })
  }

  const db = await useDb(event)
  const submission = await getSubmission(db, submissionId)
  if (!submission) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  if (submission.paid_at) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      data: {
        reason: 'already_paid',
        message_en: 'This submission is already paid for.',
        message_zh: '这条提交已经付过款了。',
      },
    })
  }

  const launch = body?.bundle_start !== undefined
  const start = String(body?.bundle_start ?? '')
  function reject(reason: string, message_en: string, message_zh: string): never {
    throw createError({ statusCode: 409, data: { reason, message_en, message_zh } })
  }
  if (launch) {
    const user = await readSession(event)
    if (!user?.sub || submission.owner_sub !== user.sub || submission.plan !== 'boost' || submission.status !== 'pending') {
      reject('not_eligible', 'Sign in with the account that submitted this listing.', '请使用提交该产品的账号登录。')
    }
    if (!bundleActive() || !isBookableMonday(start)) {
      reject('offer_closed', 'This offer or week has expired. Review the options again.', '优惠或档期已过期，请重新选择。')
    }
  }
  const plan = launch ? 'bundle' : submission.plan
  const amountCents = launch ? LAUNCH_BUNDLE.cents : effectiveAmountCents('listing', submission.plan)
  const listCents = listAmountCents('listing', submission.plan) + (launch ? adPriceCents('sidebar', 1) : 0)
  if ((launch || submission.plan === 'boost' || body?.quoted_cents !== undefined) && body?.quoted_cents !== amountCents) {
    reject('quote_changed', 'Pricing has changed. Refresh and review the total before paying.', '价格已更新，请刷新后确认总价。')
  }
  let creative
  if (launch) {
    try {
      creative = validateAd({ slot: 'sidebar', ...bookingWindow(start, 1), url: submission.url, logo: submission.logo,
        name: submission.name.slice(0, 60), headline: submission.short.slice(0, 90) })
    } catch {
      reject('bad_creative', 'Check your name, tagline and URL for the sidebar.', '请检查右栏广告的名称、标语和链接。')
    }
  }
  if (!amountCents) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      data: {
        reason: 'nothing_to_pay',
        message_en: 'This submission has no fee to pay.',
        message_zh: '这条提交没有需要支付的费用。',
      },
    })
  }

  const config = paymentConfig(event)
  const orderId = newOrderId()
  const urls = returnUrls(event, orderId)

  await createOrder(db, {
    id: orderId,
    submissionId: submission.id,
    plan,
    amountCents,
    currency: config.currency,
    provider: provider.id,
    buyerEmail: submission.email,
  })

  if (creative) {
    const held = await createAdBooking(db, {
      ...creative, weeks: 1, orderId, email: submission.email, amountCents,
    })
    if (!held) {
      await setOrderStatus(db, orderId, 'cancelled', { note: 'slot_taken' })
      reject('slot_taken', 'That week is no longer available. Choose another week or launch without the ad.', '这一周已被预订，请换一周或仅购买立即上线。')
    }
  }

  try {
    const session = await provider.createCheckout({
      orderId,
      submissionId: submission.id,
      plan,
      amountCents,
      currency: config.currency,
      email: submission.email,
      description: launch ? `${submission.name} — launch + sidebar week of ${start}` : `${submission.name} — directory listing`,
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
    console.error('[payments] checkout failed', err)
    if (launch) await setAdBookingStatus(db, orderId, 'cancelled')
    const badAmount = err instanceof PaymentError && err.code === 'bad_amount'
    await setOrderStatus(db, orderId, 'failed', {
      note: err instanceof Error ? err.message.slice(0, 200) : 'provider_error',
    })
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
