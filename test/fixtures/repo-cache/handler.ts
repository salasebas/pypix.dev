import { defineEventHandler, getRequestHeader } from 'h3'

export default defineEventHandler(event => {
  const authorization = getRequestHeader(event, 'authorization')
  const headers = new Headers({ 'User-Agent': 'npmx' })
  if (authorization) headers.set('Authorization', authorization)
  return event.context.cachedFetch!('https://ungh.cc/repos/psf/requests', { headers }, 10800)
})
