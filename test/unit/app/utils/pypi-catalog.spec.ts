import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadPypiNames } from '~/workers/pypi-catalog'

describe('browser PyPI catalog', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('reuses names for seven days, keeps stale names offline and retries the refresh', async () => {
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
      .mockResolvedValueOnce(Response.json({ projects: [{ name: 'new-package' }] }))
    vi.stubGlobal('fetch', fetch)

    expect((await loadPypiNames()).names).toEqual(['requests'])
    const expiresAt = Date.now() + 7 * 86_400_000
    vi.advanceTimersByTime(7 * 86_400_000 - 1)
    expect(await loadPypiNames()).toEqual({ names: ['requests'], expiresAt })
    expect(fetch).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await loadPypiNames()).names).toEqual(['requests'])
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
