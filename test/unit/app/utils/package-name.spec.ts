import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkPackageExists, findSimilarPackages, normalizePackageName } from '~/utils/package-name'

describe('normalizePackageName', () => {
  it.each([
    ['esbuild', 'esbuild'],
    ['@scope/package', 'package'],
    ['ESBuild', 'esbuild'],
    ['my.package', 'mypackage'],
    ['my-package', 'mypackage'],
    ['my_package', 'mypackage'],
    ['jslint', 'lint'],
    ['nodefoo', 'foo'],
    ['foojs', 'foo'],
    ['foonode', 'foo'],
    ['foo-js', 'foo'],
    ['foo-node', 'foo'],
    ['@foo/bar', 'bar'],
  ] as const)('"%s" -> "%s"', (input, expected) => {
    expect(normalizePackageName(input)).toBe(expected)
  })
})

describe('checkPackageExists', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('$fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns true when package exists', async () => {
    fetchMock.mockResolvedValue(undefined)

    const result = await checkPackageExists('vue')

    expect(result).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/pypi/package/vue', { method: 'GET' })
  })

  it('returns false when package does not exist', async () => {
    fetchMock.mockRejectedValue(new Error('404'))

    const result = await checkPackageExists('nonexistent-package')

    expect(result).toBe(false)
  })

  it('encodes regular package names', async () => {
    fetchMock.mockResolvedValue(undefined)

    await checkPackageExists('some-package')

    expect(fetchMock).toHaveBeenCalledWith('/api/pypi/package/some-package', {
      method: 'GET',
    })
  })

  it('encodes package names correctly', async () => {
    fetchMock.mockResolvedValue(undefined)

    await checkPackageExists('zope.interface')

    expect(fetchMock).toHaveBeenCalledWith('/api/pypi/package/zope.interface', {
      method: 'GET',
    })
  })
})

const searchNames = vi.hoisted(() => vi.fn())
vi.mock('~/utils/pypi-search', () => ({ searchPypiNames: searchNames }))
describe('findSimilarPackages', () => {
  beforeEach(() => {
    searchNames.mockReset()
  })

  it('returns empty array on error', async () => {
    searchNames.mockRejectedValue(new Error('Network error'))

    const result = await findSimilarPackages('test-package')

    expect(result).toEqual([])
  })

  it('marks exact name matches as exact-match', async () => {
    searchNames.mockResolvedValue({
      names: ['svelte'],
    })

    const result = await findSimilarPackages('svelte')

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      name: 'svelte',
      similarity: 'exact-match',
    })
  })

  it('returns partial matches up to the exact match', async () => {
    searchNames.mockResolvedValue({
      names: ['svel-te', 'svelte'],
    })

    const result = await findSimilarPackages('svelte')

    expect(result).toHaveLength(2)
    expect(result[0]).toEqual({
      name: 'svelte',
      similarity: 'exact-match',
    })
    expect(result[1]).toEqual({
      name: 'svel-te',
      similarity: 'very-similar',
    })
  })

  it('marks normalized matches as very-similar', async () => {
    searchNames.mockResolvedValue({
      names: ['my-pkg'],
    })

    const result = await findSimilarPackages('my_pkg')

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      name: 'my-pkg',
      similarity: 'very-similar',
    })
  })

  it('excludes non-matching packages', async () => {
    searchNames.mockResolvedValue({
      names: ['absolute-nonsense'],
    })

    const result = await findSimilarPackages('esbuild')

    expect(result).toEqual([])
  })

  it('includes packages within levenshtein distance threshold', async () => {
    searchNames.mockResolvedValue({
      names: ['sebuild'],
    })

    const result = await findSimilarPackages('esbuild')

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      name: 'sebuild',
      similarity: 'similar',
    })
  })

  it('sorts results by similarity: exact > very-similar > similar', async () => {
    searchNames.mockResolvedValue({
      names: ['sebuild', 'esbuild', 'es-build'],
    })

    const result = await findSimilarPackages('esbuild')

    expect(result).toEqual([
      { name: 'esbuild', similarity: 'exact-match' },
      { name: 'es-build', similarity: 'very-similar' },
      { name: 'sebuild', similarity: 'similar' },
    ])
  })
})
