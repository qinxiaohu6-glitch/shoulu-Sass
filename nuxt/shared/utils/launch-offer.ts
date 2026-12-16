import { LAUNCH_BUNDLE } from '../content/pricing.ts'
import { effectiveAdCents, effectiveAmountCents } from './pricing-effective.ts'
import { centsLabel } from '../content/campaign.ts'

/** Share the automatic offer across languages in this tab only. A previous
 * visit's persistent campaign marker must never suppress a fresh visit. */
export function claimLaunchOffer(browser: Pick<Window, 'sessionStorage'>, navigation?: PerformanceNavigationTiming['type']) {
  const key = 'dirtool:launch-offer'
  const campaign = String(LAUNCH_BUNDLE.startsAt)
  try {
    const store = browser.sessionStorage
    if (store.getItem(key) === campaign) return false
    store.setItem(key, campaign)
    // A tab opened before the update may have no session marker yet.
    return navigation !== 'reload' && navigation !== 'back_forward'
  } catch {
    // Leave the manual entry available if the browser blocks session storage.
    return false
  }
}

export function launchOffer(now = Date.now()) {
  const separate = effectiveAmountCents('listing', 'boost', now) + effectiveAdCents('sidebar', 1, now)
  return {
    total: centsLabel(LAUNCH_BUNDLE.cents),
    separate: centsLabel(separate),
    saving: centsLabel(separate - LAUNCH_BUNDLE.cents),
  }
}

export function offerCountdown(now: number) {
  const seconds = Math.max(0, Math.ceil((LAUNCH_BUNDLE.endsAt - now) / 1000))
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0'))
}

export function offerDeadline(zh: boolean, compact = false) {
  return new Date(LAUNCH_BUNDLE.endsAt).toLocaleString(zh ? 'zh-CN' : 'en-GB', {
    day: 'numeric', month: 'short', timeZone: 'Asia/Shanghai',
    ...(!compact && { year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  }) + (compact ? '' : ' UTC+8')
}

export function sidebarPeriod(start: string, zh: boolean) {
  const date = new Date(start + 'T00:00:00Z')
  const format = (day: Date) => day.toLocaleDateString(zh ? 'zh-CN' : 'en-US',
    { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return format(date) + ' – ' + format(new Date(date.getTime() + 6 * 86400000))
}
