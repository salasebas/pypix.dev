export default defineEventHandler(async event => {
  const keyset = await loadJWKs(event)
  const pk = keyset?.findPrivateKey({ usage: 'sign' })
  return getOauthClientMetadata(pk?.alg)
})
