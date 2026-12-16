import type { H3Event } from 'h3'

// Known withdrawals answer 410 on the first request, including old file URLs.
export function retiredPath(path: string) {
  return /^\/(?:zh\/)?(?:community|makers|blog|collections|tags)(?:\.html)?(?:\/|$)/i.test(path)
}

export function gone(event: H3Event) {
  setResponseStatus(event, 410)
  return { statusCode: 410, statusMessage: 'Gone' }
}
