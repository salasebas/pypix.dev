import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadPypiNames } from '~/workers/pypi-catalog'

describe('browser PyPI catalog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('shares a cold load, reuses names for seven days and limits offline reuse to one more day', async () => {
    vi.useFakeTimers()
    const entries = new Map<string, Response>()
    vi.stubGlobal('caches', {
      open: async () => ({
        match: async (key: string) => entries.get(key)?.clone(),
        put: async (key: string, response: Response) => entries.set(key, response),
      }),
    })
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ projects: [{ name: 'requests' }] }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockRejectedValueOnce(new Error('still offline'))
      .mockResolvedValueOnce(Response.json({ projects: [{ name: 'new-package' }] }))
    vi.stubGlobal('fetch', fetch)

    const [first, second] = await Promise.all([loadPypiNames(), loadPypiNames()])
    expect(first.names).toEqual(['requests'])
    expect(second).toEqual(first)
    const expiresAt = Date.now() + 7 * 86_400_000
    vi.advanceTimersByTime(7 * 86_400_000 - 1)
    expect(await loadPypiNames()).toEqual({ names: ['requests'], expiresAt })
    expect(fetch).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(await loadPypiNames()).toEqual({ names: ['requests'], expiresAt: expiresAt + 300_000 })
    await expect(loadPypiNames()).rejects.toThrow('PyPI returned 404')
    vi.advanceTimersByTime(86_400_000 - 1)
    expect(await loadPypiNames()).toEqual({
      names: ['requests'],
      expiresAt: expiresAt + 86_400_000,
    })
    vi.advanceTimersByTime(1)
    await expect(loadPypiNames()).rejects.toThrow('still offline')
    expect((await loadPypiNames()).names).toEqual(['new-package'])
  })

  it('still searches when the browser denies persistent storage', async () => {
    vi.stubGlobal('caches', {
      open: async () => {
        throw new Error('denied')
      },
    })
    vi.stubGlobal('fetch', async () => Response.json({ projects: [{ name: 'zope.interface' }] }))
    expect((await loadPypiNames()).names).toEqual(['zope.interface'])
  })
})
