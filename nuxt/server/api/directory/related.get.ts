import { useDb } from '../../utils/db'
import { listedRelated } from '../../utils/listed-related'
export default defineEventHandler(async event => {
  const q = String(getQuery(event).q || '').trim().slice(0,80)
  setHeader(event,'cache-control','public, max-age=120')
  return q.length < 2 ? [] : listedRelated(await useDb(event), q)
})
