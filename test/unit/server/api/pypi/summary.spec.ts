import { afterEach, describe, expect, it, vi } from 'vitest'

const upstream = vi.hoisted(() => vi.fn())
vi.mock('#server/utils/pypi-metadata', () => ({ fetchPypiProject: upstream }))

describe('PyPI summary', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it.each([
    ['FastAPI framework', 'FastAPI framework'],
    [null, ''],
  ])('returns only the latest version and summary %s', async (summary, description) => {
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('getRouterParam', () => 'fastapi')
    upstream.mockResolvedValue({
      info: { name: 'fastapi', version: '0.1', summary, description: 'A long readme' },
    })
    const { default: handler } = await import('#server/api/pypi/summary/[name].get')
    expect(await handler({} as never)).toEqual({ version: '0.1', description })
  })
})
