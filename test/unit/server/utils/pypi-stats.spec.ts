import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalCacheAdapter } from '#server/utils/cache/local'
import { fetchPypiStats } from '#server/utils/pypi-stats'

const DAY = 86_400_000
const recentData = { last_day: 35712121, last_month: 978362916, last_week: 229705247 }
const recent = (name = 'httpx', data: unknown = recentData) =>
  Response.json(
    { data, package: name, type: 'recent_downloads' },
    { headers: { 'Retry-After': '1' } },
  )

const throttle = (seconds: string) =>
  new Response(null, { status: 429, headers: { 'Retry-After': seconds } })

describe('PyPI download stats', () => {
  const upstream = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-30T14:06:14Z') })
    const entries = new Map<string, unknown>()
    vi.stubGlobal('useStorage', () => ({
      getItem: async (key: string) => entries.get(key) ?? null,
      setItem: async (key: string, value: unknown) => entries.set(key, value),
      removeItem: async (key: string) => entries.delete(key),
    }))
    vi.stubGlobal('LocalCacheAdapter', LocalCacheAdapter)
    vi.stubGlobal('getCacheAdapter', () => new LocalCacheAdapter())
    vi.stubGlobal('fetch', upstream.mockReset())
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    {
      name: 'both mirror categories',
      series: 'overall',
      data: [
        { category: 'with_mirrors', date: '2026-07-02', downloads: 27589889 },
        { category: 'with_mirrors', date: '2026-07-03', downloads: 23230772 },
        { category: 'without_mirrors', date: '2026-07-02', downloads: 27521990 },
      ],
    },
    {
      name: 'missing days and unknown versions',
      series: 'python_major',
      data: [
        { category: '2', date: '2026-07-07', downloads: 1 },
        { category: '2', date: '2026-07-13', downloads: 1 },
        { category: 'null', date: '2026-07-07', downloads: 541213 },
      ],
    },
    {
      name: 'zero downloads',
      series: 'system',
      data: [{ category: 'Darwin', date: '2026-07-02', downloads: 0 }],
    },
  ])('returns $name as the provider reported them', async ({ series, data }) => {
    upstream.mockResolvedValueOnce(
      Response.json({ data, package: 'httpx', type: `${series}_downloads` }),
    )
    expect(await fetchPypiStats('httpx', series)).toEqual({
      series,
      data,
      refreshedAt: Date.now(),
      stale: false,
    })
    expect(upstream.mock.calls[0]?.[0]).toBe(`https://pypistats.org/api/packages/httpx/${series}`)
  })

  it('reads release downloads from ClickPy for the normalized project', async () => {
    const data = [
      { date: '2026-12-29', category: '4.16.0', downloads: 61540233 },
      { date: '2026-12-29', category: 'other', downloads: 12 },
    ]
    upstream.mockResolvedValueOnce(Response.json({ data, rows: data.length }))
    expect((await fetchPypiStats('Typing_Extensions', 'version')).data).toEqual(data)
    const url = new URL(String(upstream.mock.calls[0]?.[0]))
    expect(url.origin).toBe('https://sql-clickhouse.clickhouse.com')
    expect(url.searchParams.get('param_project')).toBe('typing-extensions')
    expect(url.searchParams.get('read_overflow_mode')).toBe('throw')
  })

  it.each([
    {
      name: 'a missing ClickPy table',
      response: () => new Response('UNKNOWN_TABLE', { status: 404 }),
    },
    {
      name: 'a partial ClickPy result',
      response: () =>
        Response.json({
          data: [{ date: '2026-12-29', category: '0.29.0', downloads: 1 }],
          exception: 'Code: 158. DB::Exception: TOO_MANY_ROWS',
        }),
    },
  ])('keeps the last release downloads after $name', async ({ response }) => {
    const data = [{ date: '2026-12-28', category: '0.29.0', downloads: 35 }]
    upstream.mockResolvedValueOnce(Response.json({ data })).mockResolvedValueOnce(response())
    await fetchPypiStats('httpx', 'version')
    vi.advanceTimersByTime(DAY)
    expect(await fetchPypiStats('httpx', 'version')).toMatchObject({ data, stale: true })
  })

  it('keeps PyPI Stats available while ClickPy is throttled', async () => {
    upstream.mockResolvedValueOnce(throttle('120')).mockResolvedValueOnce(recent())
    await expect(fetchPypiStats('httpx', 'version')).rejects.toMatchObject({ statusCode: 503 })
    expect((await fetchPypiStats('httpx', 'recent')).data).toEqual(recentData)
    await expect(fetchPypiStats('flask', 'version')).rejects.toMatchObject({ statusCode: 503 })
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('shares one lookup between concurrent aliases and visitors for a day', async () => {
    upstream.mockImplementation(async () => recent('my-demo'))
    const [first, second] = await Promise.all([
      fetchPypiStats('My_Demo', 'recent'),
      fetchPypiStats('my.demo', 'recent'),
    ])
    expect(first.data).toEqual(recentData)
    expect(second).toEqual(first)
    vi.advanceTimersByTime(DAY - 1)
    expect(await fetchPypiStats('my-demo', 'recent')).toEqual(first)
    expect(upstream).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await fetchPypiStats('my-demo', 'recent')).refreshedAt).toBe(Date.now())
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('does not pause other lookups for the Retry-After sent with successful responses', async () => {
    upstream.mockResolvedValueOnce(recent()).mockResolvedValueOnce(recent('flask'))
    await fetchPypiStats('httpx', 'recent')
    expect((await fetchPypiStats('flask', 'recent')).data).toEqual(recentData)
  })

  it('reuses a concurrent refresh on another instance', async () => {
    const cache = Object.assign(new LocalCacheAdapter(), {
      setIfAbsent: vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false),
    })
    vi.stubGlobal('getCacheAdapter', () => cache)
    vi.resetModules()
    const other = await import('#server/utils/pypi-stats')
    const gate = Promise.withResolvers<Response>()
    upstream.mockReturnValueOnce(gate.promise)
    const first = fetchPypiStats('httpx', 'recent')
    await vi.advanceTimersByTimeAsync(0)
    const second = other.fetchPypiStats('HTTPX', 'recent')
    await vi.advanceTimersByTimeAsync(0)
    gate.resolve(recent())
    await vi.advanceTimersByTimeAsync(1000)
    expect(await second).toEqual(await first)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('keeps fresh data available and backs off one endpoint after a short throttle', async () => {
    upstream
      .mockResolvedValueOnce(recent())
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '1' } }))
      .mockResolvedValueOnce(recent('django'))
    const first = await fetchPypiStats('httpx', 'recent')
    await expect(fetchPypiStats('flask', 'recent')).rejects.toMatchObject({ statusCode: 503 })
    expect(await fetchPypiStats('httpx', 'recent')).toEqual(first)
    vi.advanceTimersByTime(1000)
    await expect(fetchPypiStats('flask', 'recent')).rejects.toMatchObject({ statusCode: 503 })
    expect((await fetchPypiStats('django', 'recent')).data).toEqual(recentData)
    expect(upstream).toHaveBeenCalledTimes(3)
  })

  it('remembers unknown projects for a day', async () => {
    upstream
      .mockResolvedValueOnce(new Response(null, { status: 404, headers: { 'Retry-After': '1' } }))
      .mockResolvedValueOnce(recent())
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 404 })
    vi.advanceTimersByTime(DAY - 1)
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 404 })
    expect(upstream).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await fetchPypiStats('httpx', 'recent')).data).toEqual(recentData)
  })

  it.each([
    ['../httpx', 'recent'],
    ['', 'recent'],
    ['httpx', 'python_patch'],
  ])('rejects %j with series %j without a lookup', async (name, series) => {
    await expect(fetchPypiStats(name, series)).rejects.toMatchObject({ statusCode: 404 })
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    [429, '120', 120_000],
    [429, 'Wed, 30 Dec 2026 14:08:14 GMT', 120_000],
    [429, undefined, 60_000],
    [503, '300', 300_000],
  ])('pauses every project after a %i with Retry-After %s', async (status, retryAfter, delay) => {
    upstream
      .mockResolvedValueOnce(
        new Response(null, {
          status,
          headers: retryAfter ? { 'Retry-After': retryAfter } : {},
        }),
      )
      .mockResolvedValueOnce(recent())
    await expect(fetchPypiStats('flask', 'overall')).rejects.toMatchObject({ statusCode: 503 })
    vi.advanceTimersByTime(delay - 1)
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 503 })
    expect(upstream).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await fetchPypiStats('httpx', 'recent')).data).toEqual(recentData)
  })

  it('serves dated stale data during an outage and stops after seven days', async () => {
    upstream.mockResolvedValueOnce(recent()).mockRejectedValue(new TypeError('fetch failed'))
    const { refreshedAt } = await fetchPypiStats('httpx', 'recent')
    vi.advanceTimersByTime(DAY)
    const stale = { series: 'recent', data: recentData, refreshedAt, stale: true }
    expect(await fetchPypiStats('httpx', 'recent')).toEqual(stale)
    expect(await fetchPypiStats('httpx', 'recent')).toEqual(stale)
    expect(upstream).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(6 * DAY)
    expect(await fetchPypiStats('httpx', 'recent')).toEqual(stale)
    vi.advanceTimersByTime(1)
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 503 })
  })

  it.each([
    ['another project', () => recent('flask')],
    ['negative counts', () => recent('httpx', { ...recentData, last_day: -1 })],
    ['missing counts', () => recent('httpx', { last_day: 1 })],
    ['a server error', () => new Response(null, { status: 500 })],
    ['an HTML page', () => new Response('<html>')],
  ])('retries %s after a minute without blocking other projects', async (_, response) => {
    upstream
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(recent('requests'))
      .mockResolvedValueOnce(recent())
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 503 })
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 503 })
    expect(upstream).toHaveBeenCalledTimes(1)
    expect((await fetchPypiStats('requests', 'recent')).data).toEqual(recentData)
    vi.advanceTimersByTime(60_000)
    expect((await fetchPypiStats('httpx', 'recent')).data).toEqual(recentData)
  })

  it('keeps caching locally when the shared cache is down', async () => {
    const unavailable = vi.fn().mockRejectedValue(new Error('Upstash unavailable'))
    vi.stubGlobal('getCacheAdapter', () => ({ get: unavailable, set: unavailable }))
    upstream.mockResolvedValueOnce(recent())
    const first = await fetchPypiStats('httpx', 'recent')
    expect(await fetchPypiStats('httpx', 'recent')).toEqual(first)
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('keeps the longer provider pause when parallel series are throttled', async () => {
    upstream.mockResolvedValueOnce(throttle('300')).mockResolvedValueOnce(throttle('1'))
    const responses = await Promise.allSettled([
      fetchPypiStats('httpx', 'overall'),
      fetchPypiStats('httpx', 'system'),
    ])
    expect(responses.map(result => result.status)).toEqual(['rejected', 'rejected'])
    vi.advanceTimersByTime(61_000)
    await expect(fetchPypiStats('httpx', 'recent')).rejects.toMatchObject({ statusCode: 503 })
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('keeps a newer local snapshot when shared storage comes back', async () => {
    const shared = new Map<string, unknown>()
    const cache = {
      get: async (key: string) => shared.get(key),
      set: async (key: string, value: unknown) => shared.set(key, value),
    }
    vi.stubGlobal('getCacheAdapter', () => cache)
    upstream.mockResolvedValueOnce(recent()).mockResolvedValueOnce(
      recent('httpx', {
        ...recentData,
        last_day: 123,
      }),
    )
    await fetchPypiStats('httpx', 'recent')
    vi.advanceTimersByTime(DAY)
    const unavailable = vi.fn().mockRejectedValue(new Error('Offline'))
    vi.stubGlobal('getCacheAdapter', () => ({ get: unavailable, set: unavailable }))
    const refreshed = await fetchPypiStats('httpx', 'recent')
    expect(refreshed.data).toMatchObject({ last_day: 123 })
    vi.advanceTimersByTime(16_000)
    vi.stubGlobal('getCacheAdapter', () => cache)
    expect(await fetchPypiStats('httpx', 'recent')).toEqual(refreshed)
    expect(upstream).toHaveBeenCalledTimes(2)
  })
})
