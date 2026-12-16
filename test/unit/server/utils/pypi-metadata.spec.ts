import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchPypiProject } from '#server/utils/pypi-metadata'
import { transformPypiProject } from '#server/utils/pypi-package'

const project = {
  info: { name: 'my-demo', version: '2', summary: 'Latest' },
  releases: {
    '1': [{ upload_time: '2024-01-01' }],
    '2': [{ upload_time: '2025-01-01' }],
    '3rc1': [{ upload_time: '2026-01-01' }],
  },
  urls: [],
}

describe('PyPI metadata', () => {
  const upstream = vi.fn<typeof fetch>()
  beforeEach(() => {
    vi.useFakeTimers()
    const entries = new Map<string, unknown>()
    vi.stubGlobal('useStorage', () => ({
      getItem: async (key: string) => entries.get(key),
      setItem: async (key: string, value: unknown) => entries.set(key, value),
      removeItem: async (key: string) => entries.delete(key),
    }))
    vi.stubGlobal('fetch', upstream.mockReset())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shares concurrent aliases and revalidates the project after a day', async () => {
    upstream
      .mockResolvedValueOnce(Response.json(project, { headers: { ETag: '"v1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
    const [first, second] = await Promise.all([
      fetchPypiProject('My_Demo'),
      fetchPypiProject('my.demo'),
    ])
    expect(first.info.version).toBe('2')
    expect(second).toEqual(first)
    vi.advanceTimersByTime(86_399_999)
    await fetchPypiProject('my-demo')
    expect(upstream).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await fetchPypiProject('my-demo')).info.version).toBe('2')
    expect(upstream.mock.calls[1]?.[1]?.headers).toMatchObject({ 'If-None-Match': '"v1"' })
  })

  it('keeps the project latest tag while a selected release changes files or disappears', async () => {
    const info = { name: 'my-demo', version: '1', summary: 'Original' }
    const file = { url: 'source', packagetype: 'sdist' }
    upstream
      .mockResolvedValueOnce(Response.json(project))
      .mockResolvedValueOnce(Response.json({ info, urls: [file] }))
      .mockResolvedValueOnce(
        Response.json({
          info,
          urls: [
            { ...file, yanked: true },
            { url: 'wheel', packagetype: 'bdist_wheel' },
          ],
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    const latest = await fetchPypiProject('my-demo')
    const selected = async () =>
      transformPypiProject(latest, '1', 'recent', await fetchPypiProject('my-demo', '1'))
    expect(await selected()).toMatchObject({
      'dist-tags': { latest: '2' },
      'requestedVersion': { description: 'Original', dist: { tarball: 'source' } },
    })
    vi.advanceTimersByTime(300_000)
    expect((await selected()).requestedVersion?.dist.tarball).toBe('wheel')
    vi.advanceTimersByTime(300_000)
    await expect(selected()).rejects.toMatchObject({ statusCode: 404 })
    await expect(selected()).rejects.toMatchObject({ statusCode: 503 })
  })

  it('waits for Retry-After without turning rate limits into missing packages', async () => {
    upstream
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '60' } }))
      .mockResolvedValueOnce(Response.json(project))
    await expect(fetchPypiProject('my-demo')).rejects.toMatchObject({ statusCode: 503 })
    vi.advanceTimersByTime(59_999)
    await expect(fetchPypiProject('my-demo')).rejects.toMatchObject({ statusCode: 503 })
    expect(upstream).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await fetchPypiProject('my-demo')).info.version).toBe('2')
  })
})
