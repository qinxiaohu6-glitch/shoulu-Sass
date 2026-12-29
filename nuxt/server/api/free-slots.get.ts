import { useDb } from '../utils/db'

export default defineEventHandler(async event => {
  const day = 86400
  const start = Math.floor((Date.now() / 1000 + 28800) / day) * day - 28800
  const row = await (await useDb(event)).prepare(`SELECT COUNT(*) AS n FROM submissions
    WHERE plan='free' AND intake IN ('legacy','standard') AND created_at>=? AND created_at<?`)
    .bind(start, start + day).first<{ n: number }>()
  setHeader(event, 'cache-control', 'public, max-age=0, s-maxage=15')
  return { remaining: Math.max(0, 10 - Number(row?.n ?? 0)), resets: start + day }
})
