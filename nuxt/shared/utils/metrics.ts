export const checkoutSteps = ['checkout_start', 'checkout_redirect', 'checkout_error'] as const
export type Metric = typeof checkoutSteps[number] | 'submit_flow' | 'view' | 'plans_shown' | 'plan_selected' | 'ad_view' | 'ad_click' | 'product_click'

export function allowedMetric(kind: string, segment: string): boolean {
  if (kind === 'product_click') return /^[a-z0-9_-]{1,140}$/.test(segment)
  if (kind === 'plans_shown' || kind === 'plan_selected') return ['free', 'boost', 'bundle'].includes(segment)
  if (kind === 'ad_view' || kind === 'ad_click') return /^[a-zA-Z0-9_-]{1,96}$/.test(segment)
  return checkoutSteps.some(step => step === kind) && ['boost', 'bundle', 'board', 'sidebar', 'app'].includes(segment)
}

// One bounded, anonymous batch when the wizard closes. No URLs or form values.
export const submissionStages = ['link', 'details', 'media', 'review'] as const
export const submissionIssues = [
  'url', 'lookup', 'duplicate', 'copy', 'category', 'tags', 'media_url', 'personal_daily_limit',
  'global_daily_limit', 'email_unverified', 'server', 'other',
] as const
const flowEvents = new Set([
  ...submissionStages.flatMap(stage => [stage, 'exit_' + stage]),
  ...submissionIssues, 'link_unchecked', 'check', 'login', 'attempt', 'standard', 'badge', 'paid',
  ...['free', 'boost', 'badge'].flatMap(plan => ['shown_' + plan, 'selected_' + plan]),
])

export function submissionEvents(raw: string) {
  const events = new Set(raw.split(','))
  if (events.size > 24 || !Array.from(events).every(key => flowEvents.has(key))) return []
  return Array.from(events, key => {
    if (key.startsWith('shown_')) return ['plans_shown', key.slice(6)]
    if (key.startsWith('selected_')) return ['plan_selected', key.slice(9)]
    return ['submit_flow', key]
  })
}
