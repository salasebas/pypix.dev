import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent, setResponseHeaders } from 'h3'
import type { NitroRuntimeHooks, RenderContext } from 'nitropack/types'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const versions = '/package/requests/versions'
const release = '/package/requests/v/2.32.4/_payload.json'
const entries = new Map<string, unknown>()
const hooks: Pick<NitroRuntimeHooks, 'render:before' | 'render:response'> = {
  'render:before': () => {},
  'render:response': () => {},
}

function hook<K extends keyof typeof hooks>(name: K, handler: (typeof hooks)[K]) {
  hooks[name] = handler
}

beforeAll(async () => {
  vi.stubGlobal('defineNitroPlugin', (install: (app: { hooks: { hook: typeof hook } }) => void) =>
    install({ hooks: { hook } }),
  )
  vi.stubGlobal('useStorage', () => ({
    getItem: async (key: string) => entries.get(key),
    setItem: async (key: string, value: unknown) => entries.set(key, value),
  }))
  vi.stubGlobal('useRuntimeConfig', () => ({ app: { buildId: 'current' } }))
  vi.stubGlobal('getRouteRules', () => ({ isr: 86400 }))
  vi.stubGlobal('CACHE_MAX_AGE_ONE_DAY', 86400)
  await import('#server/plugins/payload-cache')
})

beforeEach(() => entries.clear())
afterAll(() => vi.unstubAllGlobals())

interface RequestOptions {
  headers?: Record<string, string>
  responseHeaders?: Record<string, string>
  status?: number
  failedData?: boolean
}

async function request(url: string, body: string, options: RequestOptions = {}) {
  const req = new IncomingMessage(new Socket())
  req.url = url
  req.headers = options.headers ?? {}
  const res = new ServerResponse(req)
  const event = createEvent(req, res)
  event.node.req.originalUrl = url
  event.waitUntil = vi.fn()
  const ctx: RenderContext = { event, render: () => ({}) }
  await hooks['render:before'](ctx)
  if (!ctx.response) {
    const payload = url.includes('/_payload.json')
    if (payload) req.url = url.replace('/_payload.json', '')
    if (!options.failedData) {
      event.context = {
        _cachedPayloadResponse: {
          body,
          statusCode: 200,
          headers: { 'content-type': 'application/json' },
        },
      }
    }
    setResponseHeaders(event, options.responseHeaders ?? {})
    ctx.response = {
      body,
      statusCode: options.status ?? 200,
      headers: { 'content-type': payload ? 'application/json' : 'text/html' },
    }
  }
  await hooks['render:response'](ctx.response, ctx)
  setResponseHeaders(event, ctx.response.headers ?? {})
  return {
    body: ctx.response.body,
    cacheControl: res.getHeader('cache-control'),
    vary: res.getHeader('vary'),
  }
}

describe('package payload cache', () => {
  it('keeps selected versions out of the shared HTML and payload entry', async () => {
    await request(versions + '?version=2.32.4', '2.32.4')
    const payload = versions + '/_payload.json'
    expect((await request(payload + '?version=2.32.5', '2.32.5')).body).toBe('2.32.5')
    expect((await request(payload, 'latest')).body).toBe('latest')
    expect((await request(payload + '?_b=current&version=2.32.6', '2.32.6')).body).toBe('2.32.6')
    expect((await request(payload, 'unexpected render')).body).toBe('latest')
  })

  it('allows browser reuse on fresh and cached JSON, including HTML-seeded hits', async () => {
    const policy = { cacheControl: 'private, max-age=30', vary: 'Cookie' }
    expect(await request(release, 'fresh')).toMatchObject(policy)
    expect(await request(release, 'rerender')).toEqual({ ...policy, body: 'fresh' })
    expect((await request(versions, 'html payload')).cacheControl).toBeUndefined()
    expect(await request(versions + '/_payload.json?_b=current', 'rerender')).toEqual({
      ...policy,
      body: 'html payload',
    })
    expect((await request('/pds/_payload.json', 'pds')).cacheControl).toBeUndefined()
  })

  it.each<Record<string, string>>([{ cookie: 'session=a' }, { authorization: 'Bearer a' }])(
    'bypasses shared reads and writes for %o',
    async headers => {
      await request(release, 'public')
      const response = await request(release, 'viewer', { headers })
      expect(response.body).toBe('viewer')
      expect(response.cacheControl).toBeUndefined()
      expect((await request(release, 'rerender')).body).toBe('public')
    },
  )

  it.each<RequestOptions>([
    { status: 503 },
    { failedData: true },
    { responseHeaders: { 'Set-Cookie': 'session=a' } },
    { responseHeaders: { 'Cache-Control': 'private, no-store' } },
    { responseHeaders: { Expires: '0' } },
    { responseHeaders: { Vary: 'Accept-Language' } },
  ])('leaves failed or protected responses uncached for %o', async options => {
    const response = await request(release, 'unavailable', options)
    expect(response.cacheControl).toBe(options.responseHeaders?.['Cache-Control'])
    expect((await request(release, 'recovered')).body).toBe('recovered')
  })
})
