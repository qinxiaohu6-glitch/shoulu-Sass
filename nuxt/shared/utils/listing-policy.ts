/**
 * What a submission is allowed to be, and what link it publishes.
 *
 * Free is a real plan again: it waits for the owner. Boost is the paid
 * submission ($6.99). A paid row's outbound link is dofollow once `paid_at`
 * is set, and that does not get taken back. An unpaid row is nofollow unless
 * the owner stored `dofollow` or `nofollow` on the row.
 *
 * Catalogue presets do not carry `follow`. Callers that only have `is_paid`
 * keep the attribute they already had.
 */

export const PAID_SUBMISSION_PLANS = ['boost', 'standard', 'featured', 'pro', 'ad'] as const
export const RETIRED_NEW_PLANS = ['standard', 'featured', 'pro', 'ad', 'paid'] as const
export const SUBMISSION_PLANS = ['free', 'boost', 'standard', 'featured', 'pro', 'ad'] as const

export type SubmissionPlanResult =
  | { ok: true; plan: string }
  | { ok: false; code: 'plan_retired' }

/** Missing or unknown plans are free. Retired paid tiers are refused. */
export function normalizeSubmissionPlan(raw: unknown): SubmissionPlanResult {
  let plan = String(raw ?? '').trim().toLowerCase()
  if (!plan) plan = 'free'
  if ((RETIRED_NEW_PLANS as readonly string[]).includes(plan)) return { ok: false, code: 'plan_retired' }
  if (!(SUBMISSION_PLANS as readonly string[]).includes(plan)) plan = 'free'
  return { ok: true, plan }
}

export function isPaidSubmissionPlan(plan: string): boolean {
  return (PAID_SUBMISSION_PLANS as readonly string[]).includes(plan)
}

/**
 * Approved is public. Payment decides the link, not whether the page exists.
 * Hide stays a separate override and is not decided here.
 */
export function submissionIsPublic(status: string | null | undefined): boolean {
  return status === 'approved'
}

export function listingFollow(input: {
  paidAt?: number | null
  plan?: string | null
  linkFollow?: string | null
}): 'dofollow' | 'nofollow' {
  if (input.paidAt && isPaidSubmissionPlan(String(input.plan || ''))) return 'dofollow'
  const override = String(input.linkFollow || '').trim().toLowerCase()
  if (override === 'dofollow' || override === 'nofollow') return override
  return 'nofollow'
}

/** `follow` wins when a submission set it. Catalogue rows fall back to `is_paid`. */
export function outboundRel(follow: string | undefined, isPaid: boolean): string {
  const value =
    follow === 'dofollow' || follow === 'nofollow' ? follow : isPaid ? 'dofollow' : 'nofollow'
  return value === 'dofollow' ? 'noopener noreferrer' : 'nofollow noopener noreferrer'
}

/**
 * Store blurbs are imported, not written to clear a review-length floor.
 * A Play description of a few dozen characters must still be submittable.
 */
export function submissionCopyIsRelaxed(paid: boolean, listingType: string): boolean {
  return paid || listingType === 'app'
}
