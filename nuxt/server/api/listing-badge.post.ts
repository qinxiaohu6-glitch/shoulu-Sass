import { readSession } from '../utils/session'
import { badgeContext, badgeProof, checkInstallation, embedKey } from '../utils/listing-badge'

export default defineEventHandler(async event => {
  setHeader(event, 'cache-control', 'no-store')
  const me = await readSession(event)
  if (!me?.verifiedEmail) throw createError({ statusCode: 401, statusMessage: 'Sign in to verify a badge' })
  const body = await readBody(event)
  try {
    const { product, page } = badgeContext(body.product, body.page)
    const key = await embedKey(event, me.sub, product)
    const html = `<a href="https://dirtool.com/" data-dirtool="${key}"><img src="https://dirtool.com/badge.svg" width="180" height="48" alt="Listed on DirTool"></a>`
    const proof = body.verify === true && await checkInstallation(page, key) ? await badgeProof(event, me.sub, product, page) : ''
    return { html, proof }
  } catch { throw createError({ statusCode: 422, statusMessage: 'Check the public installation URL' }) }
})
