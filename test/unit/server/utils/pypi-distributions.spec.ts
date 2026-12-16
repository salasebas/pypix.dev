import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeDistribution, inspectDistribution } from '#server/utils/pypi-distributions'
import filenames from '../../../fixtures/pypi/numpy-2.5.5-filenames.json'

const file = {
  filename: 'demo-1-py3-none-any.whl',
  url: 'https://files.pythonhosted.org/packages/demo-1-py3-none-any.whl',
}
const index = {
  'filename': file.filename,
  'hashes': {},
  'core-metadata': { sha256: 'ed5abe1f194562d888843a8ced40c1c4c368cb748a856b1cf307c92fec97c1d2' },
}
const metadata =
  'Metadata-Version: 2.4\r\nRequires-Python: >=3.12\r\nRequires-Dist: numpy\r\n >=2\r\nRequires-Dist: pandas; extra == "test"\r\n\r\nRequires-Dist: fake'

describe('PyPI distribution files', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('preserves compressed platform tags and free-threaded ABI tags for NumPy 2.5.5', () => {
    const distributions = filenames.map(filename => describeDistribution({ filename }))
    expect(distributions.filter(item => item.platform)).toHaveLength(65)
    expect(distributions).toContainEqual(
      expect.objectContaining({
        python: 'cp312',
        abi: 'cp312',
        platform: 'Linux manylinux_2_27_aarch64, Linux manylinux_2_28_aarch64',
      }),
    )
    expect(distributions).toContainEqual(
      expect.objectContaining({
        python: 'cp314',
        abi: 'cp314t',
        platform: 'Windows amd64',
      }),
    )
    expect(describeDistribution(file)).toMatchObject({
      python: 'py3',
      abi: 'none',
      platform: 'any',
    })
  })

  it('reads only the hashed metadata headers without downloading the wheel', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response(metadata))
    vi.stubGlobal('fetch', upstream)
    const details = await inspectDistribution(file, index)
    expect(upstream.mock.calls.map(([url]) => url)).toEqual([file.url + '.metadata'])
    expect(details.metadata).toEqual({
      status: 'checked',
      python: '>=3.12',
      requirements: ['numpy >=2', 'pandas; extra == "test"'],
    })
  })

  it('withholds altered requirements without losing publisher information', async () => {
    const publisher = {
      kind: 'GitHub',
      repository: 'pypa/pip',
      workflow: 'release.yml',
      environment: 'pypi',
    }
    const provenance = 'https://pypi.org/integrity/pip/25.2/pip-25.2-py3-none-any.whl/provenance'
    vi.stubGlobal('fetch', async (url: string) =>
      url === provenance
        ? Response.json({ attestation_bundles: [{ publisher, attestations: [{}] }] })
        : new Response(metadata.replace('numpy', 'other')),
    )
    expect(await inspectDistribution(file, { ...index, provenance })).toEqual({
      metadata: { status: 'mismatch' },
      provenance: [publisher],
    })
  })

  it('distinguishes network failures from absent metadata and attestations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network unavailable')))
    const provenance = 'https://pypi.org/integrity/demo/1/demo-1-py3-none-any.whl/provenance'
    expect(await inspectDistribution(file, { ...index, provenance })).toEqual({
      metadata: { status: 'error' },
      provenance: null,
    })
  })

  it('avoids archive fallbacks and foreign provenance URLs when metadata is absent', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    expect(
      await inspectDistribution(file, {
        ...index,
        'core-metadata': false,
        'provenance': 'https://other.test/',
      }),
    ).toEqual({
      metadata: { status: 'unavailable' },
      provenance: null,
    })
    expect(upstream).not.toHaveBeenCalled()
  })
})
