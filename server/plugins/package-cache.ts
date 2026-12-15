import { hash } from 'ohash'

interface PackageResponse {
  body: string
  contentType: string
}

export default defineNitroPlugin(app => {
  const storage = useStorage<PackageResponse>('cache:package-pages')
  const pending = new WeakMap<object, string>()

  app.hooks.hook('render:before', async ctx => {
    const { event } = ctx
    if (!event.context.cloudflare || event.method !== 'GET') return
    if (
      getHeader(event, 'cookie') ||
      getHeader(event, 'authorization') ||
      getHeader(event, 'x-h3-session')
    )
      return
    const { pathname, origin } = getRequestURL(event)
    if (!/^\/package\/[a-z0-9-]+(?:\/v\/[\w.+!-]+)?(?:\/_payload\.json)?$/.test(pathname)) return
    if (event.path.includes('?') && !pathname.endsWith('/_payload.json')) return

    const key = hash([origin, pathname])
    const cached = await storage.getItem(key).catch(() => null)
    setResponseHeader(event, 'X-PyPix-Cache', cached ? 'hit' : 'miss')
    if (!cached) {
      pending.set(event, key)
      return
    }
    ctx.response = {
      statusCode: 200,
      statusMessage: 'OK',
      headers: { 'content-type': cached.contentType },
      body: cached.body,
    }
  })

  app.hooks.hook('render:response', (response, { event }) => {
    const key = pending.get(event)
    if (!key || response.statusCode !== 200 || getResponseStatus(event) !== 200) return
    const headers = new Headers(response.headers)
    if (headers.has('set-cookie') || getResponseHeader(event, 'set-cookie')) return
    const policy = headers.get('cache-control') ?? getResponseHeader(event, 'cache-control')
    if (/private|no-store|no-cache/i.test(String(policy))) return
    const contentType = headers.get('content-type')
    if (!contentType || typeof response.body !== 'string') return
    event.waitUntil(storage.setItem(key, { body: response.body, contentType }, { ttl: 3600 }))
  })
})
