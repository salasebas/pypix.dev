import { getRequestURL, type H3Event } from 'h3'

/**
 * Runtime payload cache for ISR-enabled routes.
 *
 * Mirrors Nuxt's pre-render `payloadCache` behavior at runtime:
 * - When an HTML page is rendered, the payload is cached (serialized by the
 *   Nuxt app plugin `payload-cache.server.ts` and stashed on event.context)
 * - When a `_payload.json` request arrives, the cache is checked first.
 *   If a cached payload exists, it's served immediately — completely skipping
 *   the full Vue SSR render.
 *
 * This eliminates redundant full SSR renders for payload requests when the
 * same route was already rendered as HTML (or as a payload) recently.
 */

const PAYLOAD_SUFFIX = '/_payload.json'
const PAYLOAD_CACHE_STORAGE_KEY = 'payload-cache'

interface CachedPayload {
  body: string
  statusCode: number
  headers: Record<string, string>
  cachedAt: number
  buildId: string
}

function getCacheRoute(event: H3Event) {
  if (event.method !== 'GET' || event.node.res.statusCode !== 200) return
  if (event.headers.has('cookie') || event.headers.has('authorization')) return
  const rules = getRouteRules(event)
  if (!rules.isr && !rules.cache) return

  const { pathname, searchParams } = getRequestURL(event)
  const isPayload = pathname.endsWith(PAYLOAD_SUFFIX)
  if (isPayload) searchParams.delete('_b')
  if (pathname.startsWith('/package/') && searchParams.size) return

  const path = isPayload ? pathname.slice(0, -PAYLOAD_SUFFIX.length) : pathname.replace(/\/$/, '')
  return { path: path || '/', isPayload }
}

function hasCachePolicy(event: H3Event, headers: Record<string, string> = {}) {
  const response = new Headers(headers)
  return ['cache-control', 'expires', 'pragma', 'set-cookie', 'vary'].some(
    name => event.node.res.hasHeader(name) || response.has(name),
  )
}

function setBrowserCacheHeaders(event: H3Event, path: string) {
  if (!path.startsWith('/package/')) return
  event.node.res.setHeader('cache-control', 'private, max-age=30')
  event.node.res.setHeader('vary', 'Cookie')
}

export default defineNitroPlugin(nitroApp => {
  if (import.meta.dev) return

  const storage = useStorage(PAYLOAD_CACHE_STORAGE_KEY)
  const buildId = useRuntimeConfig().app.buildId as string

  /**
   * Generate a cache key for a route path.
   * Includes the build ID to prevent serving stale payloads after deploys.
   */
  function getCacheKey(routePath: string): string {
    return `${buildId}:${encodeURIComponent(routePath)}`
  }

  // -------------------------------------------------------------------------
  // render:before — Serve cached payloads, skip full SSR render
  // -------------------------------------------------------------------------
  nitroApp.hooks.hook('render:before', async ctx => {
    const route = getCacheRoute(ctx.event)
    if (!route?.isPayload) return
    const routePath = route.path
    const cacheKey = getCacheKey(routePath)

    try {
      const cached = await storage.getItem<CachedPayload>(cacheKey)
      if (!cached) return

      if (cached.buildId !== buildId || cached.statusCode !== 200) return
      if (hasCachePolicy(ctx.event, cached.headers)) return

      const age = (Date.now() - cached.cachedAt) / 1000
      if (age > (routePath.startsWith('/package/') ? CACHE_MAX_AGE_ONE_DAY : 600)) return

      if (import.meta.dev) {
        // eslint-disable-next-line no-console
        console.log(`[payload-cache] HIT: ${routePath} (age: ${age.toFixed(1)}s)`)
      }

      // Set the response — this completely skips the Nuxt render function
      setBrowserCacheHeaders(ctx.event, routePath)
      ctx.response = {
        body: cached.body,
        statusCode: cached.statusCode,
        statusMessage: 'OK',
        headers: cached.headers,
      }
    } catch (error) {
      // Cache read failed — let the render proceed normally
      if (import.meta.dev) {
        // eslint-disable-next-line no-console
        console.warn(`[payload-cache] Cache read failed for ${routePath}:`, error)
      }
    }
  })

  // -------------------------------------------------------------------------
  // render:response — Cache payloads after rendering
  // -------------------------------------------------------------------------
  nitroApp.hooks.hook('render:response', (response, ctx) => {
    const payload = ctx.event.context._cachedPayloadResponse
    if (!payload || response.statusCode !== 200) return
    delete ctx.event.context._cachedPayloadResponse
    const route = getCacheRoute(ctx.event)
    if (!route || hasCachePolicy(ctx.event, response.headers)) return

    const contentType = response.headers?.['content-type']
    if (route.isPayload) {
      if (!contentType?.includes('application/json') || typeof response.body !== 'string') return
      setBrowserCacheHeaders(ctx.event, route.path)
      cachePayload(ctx.event, route.path, { ...payload, body: response.body })
    } else if (contentType?.includes('text/html')) {
      cachePayload(ctx.event, route.path, payload)
    }
  })

  /**
   * Write a payload to the cache in the background (non-blocking).
   */
  function cachePayload(
    event: H3Event,
    routePath: string,
    payload: { body: string; statusCode: number; headers: Record<string, string> },
  ) {
    const cacheKey = getCacheKey(routePath)
    const entry: CachedPayload = {
      ...payload,
      cachedAt: Date.now(),
      buildId,
    }

    // Use waitUntil for non-blocking cache writes in serverless environments
    event.waitUntil(
      storage.setItem(cacheKey, entry).catch(error => {
        if (import.meta.dev) {
          // eslint-disable-next-line no-console
          console.warn(`[payload-cache] Cache write failed for ${routePath}:`, error)
        }
      }),
    )

    if (import.meta.dev) {
      // eslint-disable-next-line no-console
      console.log(`[payload-cache] CACHED: ${routePath}`)
    }
  }
})

// Extend the H3EventContext type
declare module 'h3' {
  interface H3EventContext {
    _cachedPayloadResponse?: {
      body: string
      statusCode: number
      headers: Record<string, string>
    }
  }
}
