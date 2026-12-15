import { LAUNCH_BUNDLE } from '../content/pricing.ts'
import { effectiveAdCents, effectiveAmountCents } from './pricing-effective.ts'
import { centsLabel } from '../content/campaign.ts'

/** All languages share the same campaign. Claim it only on the first eligible
 * homepage mount. When storage is unavailable, leave the manual offer usable
 * without interrupting every fresh page load. */
export function claimLaunchOffer(browser: Pick<Window, 'localStorage' | 'sessionStorage'>, start = LAUNCH_BUNDLE.startsAt) {
  const key = 'dirtool:launch-offer'
  const campaign = String(start)
  for (const type of ['localStorage', 'sessionStorage'] as const) {
    try {
      const store = browser[type]
      if (store.getItem(key) === campaign) return false
      store.setItem(key, campaign)
      return true
    } catch {
      // Storage can throw on access as well as on write in private browsing.
    }
  }
  return false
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
