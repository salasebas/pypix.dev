import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchPypiIndex } from '#shared/pypi/name-search'

const DAY = 86_400_000

function catalog(names: string[]) {
  const projects = names.map((name, i) => ({ '_last-serial': i, name }))
  const bytes = new TextEncoder().encode(
    JSON.stringify({ meta: { 'api-version': '1.4' }, projects }),
  )
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
        controller.close()
      },
    }),
  )
}

describe('PyPI project names', () => {
  const upstream = vi.fn<typeof fetch>()
  let background: Promise<unknown>[] = []

  async function search(query: string) {
    const { getPypiSearchIndex } = await import('#server/utils/pypi-names')
    const index = await getPypiSearchIndex(task => background.push(task))
    return searchPypiIndex(index, query, 10).names
  }

  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', upstream.mockReset())
    background = []
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reads names split across network chunks and shares one download', async () => {
    upstream.mockImplementation(async () => catalog(['zope.interface', 'requests', 'Django']))
    expect(await Promise.all([search('zope interface'), search('django')])).toEqual([
      ['zope.interface'],
      ['Django'],
    ])
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('keeps the old list when a refresh ends early', async () => {
    const complete = await catalog(['requests', 'django']).text()
    upstream
      .mockImplementationOnce(async () => catalog(['requests', 'django']))
      .mockImplementationOnce(
        async () => new Response(complete.slice(0, complete.indexOf('},{') + 1)),
      )
    await search('django')
    vi.advanceTimersByTime(DAY)
    await search('django')
    await Promise.all(background)
    expect(await search('django')).toEqual(['django'])
  })

  it('answers from the old list while a daily refresh runs or fails', async () => {
    upstream
      .mockImplementationOnce(async () => catalog(['requests']))
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(async () => catalog(['requests', 'requests-new']))
    expect(await search('requests')).toEqual(['requests'])

    vi.advanceTimersByTime(DAY)
    expect(await search('requests')).toEqual(['requests'])
    await Promise.all(background)
    expect(await search('requests')).toEqual(['requests'])
    expect(upstream).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(5 * 60_000)
    expect(await search('requests')).toEqual(['requests'])
    await Promise.all(background)
    expect(await search('requests')).toEqual(['requests', 'requests-new'])
  })

  it.each([
    ['an outage', 'PyPI unavailable', () => new Response(null, { status: 503 })],
    ['an empty list', 'empty project list', () => catalog([])],
  ])('recovers on the next search after %s', async (_, message, failure) => {
    upstream
      .mockImplementationOnce(async () => failure())
      .mockImplementationOnce(async () => catalog(['requests']))
    await expect(search('requests')).rejects.toThrow(message)
    expect(await search('requests')).toEqual(['requests'])
  })
})
