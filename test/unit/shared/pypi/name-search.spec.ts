import { describe, expect, it } from 'vitest'
import {
  buildPypiSearchIndex,
  normalizePypiSearchTerm,
  searchPypiIndex,
} from '#shared/pypi/name-search'

describe('PyPI name search', () => {
  it('normalizes whitespace and runs of PyPI separators', () => {
    expect(normalizePypiSearchTerm(' Better Auth._-package ')).toBe('better-auth-package')
  })

  it('deduplicates normalized matches while preserving the canonical display name', () => {
    const index = buildPypiSearchIndex(['zope.interface', 'zope-interface', 'requests'])
    expect(searchPypiIndex(index, 'zope interface', 10)).toEqual({
      names: ['zope.interface'],
      total: 1,
    })
  })

  it('ranks exact, popular prefix, prefix, token and contains matches', () => {
    const index = buildPypiSearchIndex(['a-fast', 'breakfast', 'fastapi', 'fast', 'fastx'])
    expect(searchPypiIndex(index, 'fast', 10).names).toEqual([
      'fast',
      'fastapi',
      'fastx',
      'a-fast',
      'breakfast',
    ])
  })

  it('extends a ranked page without changing the total', () => {
    const index = buildPypiSearchIndex(['auth-c', 'auth-b', 'auth-a'])
    expect(searchPypiIndex(index, 'auth', 2)).toEqual({ names: ['auth-a', 'auth-b'], total: 3 })
    expect(searchPypiIndex(index, 'auth', 2, 'name-desc').names).toEqual(['auth-c', 'auth-b'])
    expect(searchPypiIndex(index, 'auth', 2, 'name-desc', 2)).toEqual({
      names: ['auth-a'],
      total: 3,
    })
    expect(searchPypiIndex(index, 'auth', 3).names).toEqual(['auth-a', 'auth-b', 'auth-c'])
  })
})
