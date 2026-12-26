export const checkoutSteps = ['checkout_start', 'checkout_redirect', 'checkout_error'] as const
export type Metric = typeof checkoutSteps[number] | 'view' | 'plans_shown' | 'plan_selected' | 'ad_view' | 'ad_click' | 'product_click'

export function allowedMetric(kind: string, segment: string): boolean {
  if (kind === 'product_click') return /^[a-z0-9_-]{1,140}$/.test(segment)
  if (kind === 'plans_shown' || kind === 'plan_selected') return ['free', 'boost', 'bundle'].includes(segment)
  if (kind === 'ad_view' || kind === 'ad_click') return /^[a-zA-Z0-9_-]{1,96}$/.test(segment)
  return checkoutSteps.some(step => step === kind) && ['boost', 'bundle', 'board', 'sidebar', 'app'].includes(segment)
}
