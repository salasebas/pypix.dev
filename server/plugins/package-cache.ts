import { hash } from 'ohash'
import { isError } from 'h3'
import { CACHE_MAX_AGE_ONE_DAY } from '#shared/utils/constants'

interface PackageResponse {
  body: string
  contentType: string
  renderedAt: number
}

type RenderResult = PackageResponse | { error: unknown } | undefined

const fresh = CACHE_MAX_AGE_ONE_DAY
const retention = fresh + 3600

export default defineNitroPlugin(app => {
  const storage = useStorage<PackageResponse>('cache:package-pages')
  const pending = new Map<string, Promise<RenderResult>>()

  app.hooks.hook('render:before', async ctx => {
    const { event, render } = ctx
    if (ctx.response || !event.context.cloudflare || event.method !== 'GET') return
    if (
      getHeader(event, 'cookie') ||
      getHeader(event, 'authorization') ||
      getHeader(event, 'x-h3-session')
    )
      return
    const { pathname, origin, searchParams } = getRequestURL(event)
    if (!/^\/package\/[a-z0-9-]+(?:\/v\/[\w.+!-]+)?(?:\/_payload\.json)?$/.test(pathname)) return
    const payload = pathname.endsWith('/_payload.json')
    if (searchParams.size && (!payload || [...searchParams.keys()].some(key => key !== '_b')))
      return

    const route = pathname.replace(/\/_payload\.json$/, '')
    const htmlKey = hash([origin, route])
    const payloadKey = hash([origin, route + '/_payload.json'])
    const key = payload ? payloadKey : htmlKey
    async function purge() {
      await Promise.allSettled([storage.removeItem(htmlKey), storage.removeItem(payloadKey)])
    }
    function serve(entry: PackageResponse, state: string) {
      setResponseHeader(event, 'X-PyPix-Cache', state)
      ctx.response = {
        statusCode: 200,
        statusMessage: 'OK',
        headers: { 'content-type': entry.contentType },
        body: entry.body,
      }
    }
    const cached = await storage.getItem(key).catch(() => null)
    if (cached && Date.now() - cached.renderedAt < fresh * 1000) return serve(cached, 'hit')
    const active = pending.get(key)
    if (active) {
      const result = await active
      if (result && 'error' in result) throw result.error
      if (result) return serve(result, 'coalesced')
      return
    }

    const { promise, resolve } = Promise.withResolvers<RenderResult>()
    pending.set(key, promise)
    setResponseHeader(event, 'X-PyPix-Cache', 'miss')
    event.context.cachePackagePayload = !payload
    try {
      const response = await render(event)
      ctx.response = response
      const status = response.statusCode ?? getResponseStatus(event)
      if (
        status === 404 ||
        status === 410 ||
        getResponseStatus(event) === 404 ||
        getResponseStatus(event) === 410
      ) {
        await purge()
        return
      }
      if (status !== 200 || getResponseStatus(event) !== 200 || event.context.packageDataError)
        return
      const headers = new Headers(response.headers)
      if (headers.has('set-cookie') || getResponseHeader(event, 'set-cookie')) return
      const policy = [headers.get('cache-control'), getResponseHeader(event, 'cache-control')]
      if (/private|no-store|no-cache/i.test(policy.join(','))) return
      const contentType = headers.get('content-type')
      if (!contentType || typeof response.body !== 'string') return
      const entry = { body: response.body, contentType, renderedAt: Date.now() }
      const writes = [storage.setItem(key, entry, { ttl: retention })]
      const data = event.context._cachedPayloadResponse
      if (!payload && data) {
        writes.push(
          storage.setItem(
            payloadKey,
            {
              body: data.body,
              contentType: 'application/json;charset=utf-8',
              renderedAt: entry.renderedAt,
            },
            { ttl: retention },
          ),
        )
      }
      resolve(entry)
      await Promise.allSettled(writes)
    } catch (error) {
      if (isError(error) && (error.statusCode === 404 || error.statusCode === 410)) await purge()
      if (
        cached &&
        Date.now() - cached.renderedAt < retention * 1000 &&
        isError(error) &&
        error.statusCode >= 500
      ) {
        resolve(cached)
        return serve(cached, 'stale')
      }
      resolve({ error })
      throw error
    } finally {
      resolve(undefined)
      pending.delete(key)
    }
  })
})
