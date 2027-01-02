import { createApp, createRouter, toWebHandler } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import chart from '#server/api/pypi/stats/[name]/chart.svg.get'
import { LocalCacheAdapter } from '#server/utils/cache/local'
import { renderPypiStatsChart } from '#server/utils/pypi-stats-chart'

const DAY = 86_400_000
const request = toWebHandler(
  createApp().use(createRouter().get('/api/pypi/stats/:name/chart.svg', chart)),
)
const get = (name: string, query = '?days=30&theme=light') =>
  request(new Request(`https://pypix.dev/api/pypi/stats/${name}/chart.svg${query}`))
const overall = (data: { date: string; downloads: number; category?: string }[]) =>
  Response.json({
    package: 'my-demo',
    type: 'overall_downloads',
    data: data.map(day => ({ category: 'without_mirrors', ...day })),
  })

describe('PyPI downloads chart', () => {
  const upstream = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-30T14:06:14Z'), toFake: ['Date'] })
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

  it('describes totals, peak, period and missing days, and draws zero apart from missing', async () => {
    upstream.mockResolvedValueOnce(
      overall([
        { date: '2026-12-27', downloads: 1200 },
        { date: '2026-12-28', downloads: 0 },
        { date: '2026-12-28', downloads: 9999, category: 'with_mirrors' },
        { date: '2026-12-29', downloads: 300 },
      ]),
    )
    const response = await get('my-demo', '?days=7&theme=light')
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8')
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400')
    const svg = await response.text()
    expect(svg).toContain('Downloads of my-demo in the last 7 days')
    expect(svg).toContain(
      '1,500 downloads from Dec 23, 2026 to Dec 29, 2026 (UTC), excluding known mirrors. Daily peak: 1,200. No data for 4 of 7 days.',
    )
    const [gaps, bars] = Array.from(svg.matchAll(/<g .*<\/g>/g), ([group]) =>
      Array.from(group.matchAll(/ height="([\d.]+)"/g), match => Number(match[1])),
    )
    expect(gaps).toEqual([72, 72, 72, 72])
    expect(bars).toEqual([72, 1, 18])
  })

  it('reuses one series for every variant and refreshes it after a day', async () => {
    upstream.mockImplementation(async () => overall([{ date: '2026-12-29', downloads: 42 }]))
    const light = await (await get('my-demo')).text()
    vi.advanceTimersByTime(DAY / 2)
    const dark = await (await get('my-demo', '?days=30&theme=dark')).text()
    expect(light).toContain('fill="#ffffff"')
    expect(dark).toContain('fill="#0d1117"')
    for (const svg of [light, dark]) expect(svg).toContain('from Nov 30, 2026 to Dec 29, 2026')
    vi.advanceTimersByTime(DAY / 2 - 1000)
    expect((await get('my-demo')).headers.get('Cache-Control')).toBe('public, max-age=300')
    expect(upstream).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    await get('my-demo')
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['My_Demo', '?days=30&theme=dark'],
    ['my%2Ddemo', '?days=30&theme=dark'],
    ['my-demo', '?theme=dark'],
    ['my-demo', '?theme=dark&days=30'],
    ['my-demo', '?days=30&theme=d%61rk'],
    ['my-demo', '?days=30&theme=dark&'],
  ])('redirects %s%s to one canonical URL', async (name, query) => {
    const response = await get(name, query)
    expect(response.status).toBe(308)
    expect(response.headers.get('Location')).toBe(
      '/api/pypi/stats/my-demo/chart.svg?days=30&theme=dark',
    )
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    ['my-demo', '?days=31'],
    ['my-demo', '?days=030'],
    ['my-demo', '?days=7&days=30'],
    ['my-demo', '?theme=blue'],
    ['my-demo', '?title=hello'],
    ['%3Cscript%3E', ''],
    ['..%2Frequests', ''],
  ])('rejects %s%s without a lookup', async (name, query) => {
    const response = await get(name, query)
    expect(response.status).toBe(400)
    expect(response.headers.get('Cache-Control')).toBeNull()
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    ['No download data yet', () => new Response(null, { status: 404 })],
    ['Download data unavailable', () => new Response(null, { status: 500 })],
    ['No data for this period', () => overall([{ date: '2026-07-04', downloads: 9 }])],
  ])('shows "%s" as an image instead of a zero chart', async (message, response) => {
    upstream.mockResolvedValueOnce(response())
    const result = await get('my-demo')
    expect(result.status).toBe(200)
    const svg = await result.text()
    expect(svg).toContain(`<desc id="desc">${message}</desc>`)
    expect(svg).not.toContain('0 downloads')
  })

  it('retries soon while it shows an outage or cached data', async () => {
    upstream.mockResolvedValueOnce(overall([{ date: '2026-12-29', downloads: 42 }]))
    await get('my-demo')
    vi.advanceTimersByTime(DAY)
    upstream.mockResolvedValue(new Response(null, { status: 500 }))
    const stale = await get('my-demo')
    expect(await stale.text()).toContain('42 downloads')
    expect(stale.headers.get('Cache-Control')).toBe('public, max-age=300')
    const unavailable = await get('other')
    expect(unavailable.headers.get('Cache-Control')).toBe('public, max-age=300')
  })

  it('escapes every label', () => {
    const svg = renderPypiStatsChart({
      project: `"><script>alert('1')</script>&`,
      days: 7,
      theme: 'light',
      content: '<img src="https://example.com">',
    })
    expect(svg).not.toMatch(/<script|<img/)
    expect(svg).toContain('&quot;&gt;&lt;script&gt;')
    expect(svg).toContain('&lt;img src=&quot;https://example.com&quot;&gt;')
  })
})
