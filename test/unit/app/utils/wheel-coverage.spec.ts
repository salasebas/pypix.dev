import { describe, expect, it } from 'vitest'
import { wheelCoverage } from '~/utils/wheel-coverage'
import numpyFiles from '../../../fixtures/pypi/numpy-2.5.5-filenames.json'

function wheel(tags: string) {
  return { filename: `demo-1.0-${tags}.whl`, type: 'bdist_wheel' }
}

describe('wheelCoverage', () => {
  it('maps the recorded NumPy files to Python versions, platforms and architectures', () => {
    const coverage = wheelCoverage(
      numpyFiles.map(filename => ({
        filename,
        type: filename.endsWith('.whl') ? 'bdist_wheel' : 'sdist',
      })),
    )
    expect(coverage.published).toEqual({ wheels: 65, sources: 1, others: 0 })
    expect(coverage.pythons).toEqual([
      'CPython 3.12',
      'CPython 3.13',
      'CPython 3.14',
      'CPython 3.14t',
      'CPython 3.15',
      'CPython 3.15t',
    ])
    expect(coverage.platforms).toEqual([
      { platform: 'Linux (glibc) aarch64', wheels: [1, 1, 1, 1, 1, 1] },
      { platform: 'Linux (glibc) x86_64', wheels: [1, 1, 1, 1, 1, 1] },
      { platform: 'Linux (musl) aarch64', wheels: [1, 1, 1, 1, 1, 1] },
      { platform: 'Linux (musl) x86_64', wheels: [1, 1, 1, 1, 1, 1] },
      { platform: 'macOS arm64', wheels: [2, 2, 2, 2, 2, 2] },
      { platform: 'macOS x86_64', wheels: [2, 2, 2, 1, 2, 2] },
      { platform: 'Windows amd64', wheels: [1, 1, 1, 1, 1, 1] },
      { platform: 'Windows arm64', wheels: [1, 1, 1, 1, 1, 1] },
      { platform: 'Windows x86', wheels: [1, 1, 1, 1, 1, 1] },
    ])
  })

  it('reports a universal wheel for any platform, listed before platform wheels', () => {
    expect(
      wheelCoverage([wheel('cp312-cp312-win_amd64'), wheel('py2.py3-none-any')]),
    ).toMatchObject({
      pythons: ['CPython 3.12', 'Python 2', 'Python 3'],
      platforms: [
        { platform: 'any', wheels: [0, 1, 1] },
        { platform: 'Windows amd64', wheels: [1, 0, 0] },
      ],
    })
  })

  it.each([
    ['cp39-abi3-macosx_10_9_universal2', ['CPython 3.9+'], ['macOS arm64', 'macOS x86_64']],
    [
      'cp315-abi3.abi3t-manylinux_2_34_ppc64le',
      ['CPython 3.15+', 'CPython 3.15t+'],
      ['Linux (glibc) ppc64le'],
    ],
    ['pp311-pypy311_pp73-manylinux2014_i686', ['PyPy 3.11'], ['Linux (glibc) i686']],
    ['py3-none-linux_armv6l', ['Python 3'], ['Linux armv6l']],
    ['py310-none-any', ['Python 3.10+'], ['any']],
    ['ip27-none-plan9_mips', ['IronPython 2.7'], ['plan9_mips']],
  ])('reads the tags of %s', (tags, pythons, platforms) => {
    const coverage = wheelCoverage([wheel(tags)])
    expect(coverage.pythons).toEqual(pythons)
    expect(coverage.platforms.map(row => row.platform)).toEqual(platforms)
  })

  it('counts source and legacy files without claiming wheel coverage', () => {
    expect(
      wheelCoverage([
        { filename: 'demo-1.0.tar.gz', type: 'sdist' },
        { filename: 'demo-1.0-py2.7.egg', type: 'bdist_egg' },
      ]),
    ).toEqual({
      published: { wheels: 0, sources: 1, others: 1 },
      pythons: [],
      platforms: [],
    })
  })
})
