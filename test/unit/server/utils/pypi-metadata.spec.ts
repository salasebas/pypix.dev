import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleApiError } from '#server/utils/error-handler'
import { fetchPypiProject } from '#server/utils/pypi-metadata'
import { transformPypiProject } from '#server/utils/pypi-package'
import requests from '../../../fixtures/pypi/requests-2.32.5.json'
import fixedRequests from '../../../fixtures/pypi/requests-2.33.0.json'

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

  it('keeps advisories tied to the selected release across a fix and a failed refresh', async () => {
    vi.stubGlobal('defineEventHandler', defineEventHandler)
    vi.stubGlobal('getQuery', getQuery)
    vi.stubGlobal('getRouterParam', getRouterParam)
    vi.stubGlobal('handleApiError', handleApiError)
    const handler = (await import('#server/api/pypi/package/[name].get')).default
    const overview = (version: string) => {
      const request = new IncomingMessage(new Socket())
      request.url = `/api/pypi/package/requests?view=overview&version=${version}`
      const event = createEvent(request, new ServerResponse(request))
      event.context.params = { name: 'requests' }
      return handler(event)
    }

    upstream.mockImplementation(async url => {
      switch (String(url)) {
        case 'https://pypi.org/pypi/requests/json':
          return Response.json({ ...fixedRequests, releases: {} })
        case 'https://pypi.org/pypi/requests/2.32.5/json':
          return Response.json(requests)
        case 'https://pypi.org/pypi/requests/2.33.0/json':
          return Response.json(fixedRequests)
        default:
          throw new Error(`Unexpected URL: ${url}`)
      }
    })

    expect(await overview('2.32.5')).toMatchObject({ releaseCounts: { advisories: 1 } })
    expect(await overview('2.33.0')).toMatchObject({ releaseCounts: { advisories: 0 } })
    vi.advanceTimersByTime(300_000)
    upstream.mockResolvedValueOnce(new Response(null, { status: 503 }))
    await expect(overview('2.32.5')).rejects.toMatchObject({ statusCode: 503 })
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
