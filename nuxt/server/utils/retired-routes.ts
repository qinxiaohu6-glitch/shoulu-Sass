import type { H3Event } from 'h3'

export { retiredPath } from '../../shared/utils/retired'

export function gone(event: H3Event) {
  setResponseStatus(event, 410)
  return { statusCode: 410, statusMessage: 'Gone' }
}
