export interface CheckoutLink { ok: boolean; url?: string; amount_cents?: number }

/** Last check against the price the buyer actually accepted, before leaving DirTool. */
export function checkoutUrl(result: CheckoutLink, cents: number, zh: boolean) {
  if (!result?.ok || !result.url) throw new Error('Missing checkout URL')
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents !== result.amount_cents) {
    throw Object.assign(new Error('Checkout total differs from quote'), {
      data: { reason: 'quote_changed', ...quoteChanged(zh) },
    })
  }
  return result.url
}

function quoteChanged(zh: boolean) {
  return zh
    ? { message_zh: '价格已更新，请刷新页面并确认新金额后再付款。' }
    : { message_en: 'Pricing changed. Refresh and review the new total before paying.' }
}
