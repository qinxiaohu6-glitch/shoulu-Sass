/**
 * The Monday job.
 *
 * Cloudflare runs a Worker on a Cron Trigger and Nitro re-emits it as the
 * `cloudflare:scheduled` runtime hook. The handler freezes the week that just
 * closed into `week_archive` so its tally outlives the `votes` rows it came
 * from — see `server/utils/archive.ts` for why that matters.
 *
 * The hook never fires under `nuxt dev`, so this plugin is inert locally; the
 * same function is reachable by hand through `POST /api/admin/archive`, which
 * is how it gets tested.
 *
 * Nothing here throws: a cron failure that rejects would show up as a Worker
 * error with no context. It logs and returns, and the next tick retries —
 * `archiveWeek` is idempotent, so a retry cannot double-count.
 */

import { scheduledApproval } from '../utils/mail'
import { checkDueBadges } from '../utils/badge-review'
import { previousWeekId, archiveWeek } from '../utils/archive'
import { useDb } from '../utils/db'
import { loadEligibleListedAt } from '../utils/eligible-listings'

type ScheduledPayload = { env: Record<string, string>; context: { waitUntil: (job: Promise<unknown>) => void }; controller: { cron: string } }

export default defineNitroPlugin((nitro) => {
  // The `cloudflare:scheduled` hook is declared by Nitro's Cloudflare preset,
  // which is only in scope when building for that target. Casting the hook
  // registry keeps this file typechecking under the default preset too.
  const hooks = nitro.hooks as unknown as {
    hook(name: string, handler: (payload: ScheduledPayload) => unknown): void
  }

  hooks.hook('cloudflare:scheduled', async ({ env, controller, context }) => {
    try {
      const db = await useDb({ context: { cloudflare: { env } } })
      if (controller.cron === '*/15 * * * *') {
        await checkDueBadges(db, row => {
          const job = scheduledApproval(row, env)
          if (job) context.waitUntil(job)
        })
        return
      }
      const week = previousWeekId()
      const eligible = await loadEligibleListedAt(db)
      const result = await archiveWeek(db, week, eligible)
      console.log(`[cron] archived ${result.week}: ${result.rows} listings`)
    } catch (err) {
      console.error('[cron] task failed', controller.cron, err)
    }
  })
})
