import { loadJWKs } from '#server/utils/atproto/oauth'

export default defineEventHandler(async event => {
  const keys = await loadJWKs(event)
  return keys?.publicJwks ?? { keys: [] }
})
