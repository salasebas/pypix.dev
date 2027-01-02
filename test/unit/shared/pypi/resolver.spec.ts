import { describe, expect, it } from 'vitest'
import { createPypiRegistry } from '#shared/pypi/registry'
import { resolveDependencies, type LoadCandidates } from '#shared/pypi/resolver'
import { matchesMarker, parseCompatibleWheel, supportsPython } from '#shared/pypi/environment'
import type { ResolutionEnvironment } from '#shared/types/dependency-resolution'
import recorded from '../../../fixtures/pypi/uv-resolutions.json'

const linux: ResolutionEnvironment = {
  python: '3.13',
  platform: 'linux',
  extras: [],
  date: '2026-06-30',
}

function parsePin(pin: string) {
  const [, name = '', extras = '', version = ''] = pin.match(/^([^[=]+)(?:\[(.*)\])?==(.*)$/) ?? []
  return { name, extras: extras.split(',').filter(Boolean), version }
}

async function replay(url: string) {
  const body = (recorded.responses as Record<string, unknown>)[url]
  if (!body) throw new Error(`Not needed by uv: ${url}`)
  return new Response(typeof body === 'string' ? body : JSON.stringify(body))
}

describe('recorded uv resolutions', () => {
  it.each(recorded.cases)(
    'matches uv for $requirement on Python $python and $platform',
    async ({ requirement, python, platform, uv }) => {
      const { name, version, extras } = parsePin(requirement)
      const environment = { python, platform, extras, date: recorded.date } as ResolutionEnvironment
      const resolution = await resolveDependencies(
        { name, version },
        environment,
        createPypiRegistry(environment, replay),
      )
      const pins =
        resolution.status === 'resolved'
          ? resolution.packages.map(item => `${item.name}==${item.version}`).sort()
          : null
      expect(pins).toEqual(uv?.filter(pin => parsePin(pin).name !== name) ?? null)
      expect(resolution.status).toBe(uv ? 'resolved' : 'unsatisfiable')
    },
  )
})

function createIndex(releases: Record<string, string[]>): LoadCandidates {
  return async name =>
    Object.entries(releases)
      .map(([pin, requirements]) => ({ ...parsePin(pin), requirements }))
      .filter(item => item.name === name)
      .map(({ version, requirements }) => ({
        version,
        isPrerelease: /[ab]\d/.test(version),
        isYanked: false,
        loadRequirements: async () => requirements,
      }))
}

function resolve(releases: Record<string, string[]>, extras: string[] = []) {
  return resolveDependencies(
    { name: 'root', version: '1' },
    { ...linux, extras },
    createIndex(releases),
  )
}

describe('resolveDependencies', () => {
  it('counts a shared dependency and a dependency cycle once', async () => {
    await expect(
      resolve({
        'root==1': ['left', 'Right_Side'],
        'left==1': ['shared>=1'],
        'right-side==1': ['shared<3', 'root'],
        'shared==2': [],
        'shared==3': [],
      }),
    ).resolves.toEqual({
      status: 'resolved',
      packages: [
        { name: 'left', version: '1' },
        { name: 'right-side', version: '1' },
        { name: 'shared', version: '2' },
      ],
    })
  })

  it('downgrades the shared package that blocks newer releases, as uv does', async () => {
    const conflicting = Array.from({ length: 10 }, (_, index) => [
      `late==${index + 3}`,
      ['shared<2'],
    ])
    await expect(
      resolve({
        'root==1': ['shared', 'late'],
        'shared==1': [],
        'shared==2': [],
        'late==2': ['shared'],
        ...Object.fromEntries(conflicting),
      }),
    ).resolves.toMatchObject({
      packages: expect.arrayContaining([
        { name: 'late', version: '12' },
        { name: 'shared', version: '1' },
      ]),
    })
  })

  it('names the package with no version that fits conflicting requirements', async () => {
    await expect(
      resolve({
        'root==1': ['left', 'right'],
        'left==1': ['shared<2'],
        'right==1': ['shared>=2'],
        'shared==1': [],
        'shared==2': [],
      }),
    ).resolves.toEqual({ status: 'unsatisfiable', conflict: 'shared' })
  })

  it('follows extras requested by dependencies and by the release itself', async () => {
    const releases = {
      'root==1': ["root[net]; extra == 'all'", "client[tls]; extra == 'net'"],
      'client==1': ["crypto; extra == 'tls'", "docs; extra == 'docs'"],
      'crypto==1': [],
      'docs==1': [],
    }
    await expect(resolve(releases)).resolves.toEqual({ status: 'resolved', packages: [] })
    await expect(resolve(releases, ['all'])).resolves.toMatchObject({
      packages: [{ name: 'client' }, { name: 'crypto' }],
    })
  })

  it('prefers stable releases and matches wildcard ranges against short versions', async () => {
    await expect(
      resolve({
        'root==1': ['stable>=1.0b1', 'preview>=2.0b1', 'short==1.0.*', 'padded==1.2.0.*'],
        'stable==1': [],
        'stable==2.0b1': [],
        'preview==1': [],
        'preview==2.0b1': [],
        'short==1': [],
        'padded==1.2': [],
      }),
    ).resolves.toMatchObject({
      packages: [
        { name: 'stable', version: '1' },
        { name: 'preview', version: '2.0b1' },
        { name: 'short', version: '1' },
        { name: 'padded', version: '1.2' },
      ],
    })
  })

  it.each([
    'dep @ https://example.com/dep.whl',
    "dep; unknown_variable == '1'",
    "dep; platform_release >= '5'",
    'dep>=1.*',
  ])('reports %s as incomplete', async requirement => {
    const indexes: Record<string, string[]>[] = [{ 'dep==1': [] }, {}]
    for (const releases of indexes)
      await expect(resolve({ 'root==1': [requirement], ...releases })).resolves.toEqual({
        status: 'incomplete',
      })
  })
})

describe('createPypiRegistry', () => {
  const wheel = {
    'filename': 'demo-1-py3-none-any.whl',
    'url': 'https://files.pythonhosted.org/demo-1-py3-none-any.whl',
    'core-metadata': true,
    'upload-time': '2026-06-30T23:59:59Z',
  }
  const root = { name: 'demo', version: '1' }

  function resolveFile(
    file: object,
    metadataStatus = 200,
    metadata = 'Name: Demo\nVersion: 1.0\n\nRequires-Dist: body-text',
  ) {
    return resolveDependencies(
      root,
      linux,
      createPypiRegistry(linux, async url =>
        url.endsWith('.metadata')
          ? new Response(metadata, { status: metadataStatus })
          : Response.json({ files: [{ ...wheel, ...file }] }),
      ),
    )
  }

  it('includes uploads through the end of the selected UTC day', async () => {
    await expect(resolveFile({})).resolves.toEqual({ status: 'resolved', packages: [] })
    await expect(resolveFile({ 'upload-time': '2026-07-01T00:00:00Z' })).resolves.toMatchObject({
      status: 'unsatisfiable',
    })
  })

  it('does not present missing or failed metadata as an empty graph', async () => {
    await expect(resolveFile({ 'core-metadata': false })).resolves.toEqual({ status: 'incomplete' })
    for (const metadata of ['', 'Name: other\nVersion: 1', 'Name: demo\nVersion: 2'])
      await expect(resolveFile({}, 200, metadata)).resolves.toEqual({ status: 'incomplete' })
    await expect(resolveFile({}, 503)).rejects.toThrow('503')
  })

  it('accepts a yanked release only when it is the compared pin', async () => {
    await expect(resolveFile({ yanked: 'broken' })).resolves.toMatchObject({ status: 'resolved' })
    const registry = createPypiRegistry(linux, async url => {
      if (url.endsWith('.metadata'))
        return new Response('Name: demo\nVersion: 1\nRequires-Dist: yanked\n')
      return Response.json({ files: [url.includes('yanked') ? { ...wheel, yanked: '' } : wheel] })
    })
    await expect(resolveDependencies(root, linux, registry)).resolves.toEqual({
      status: 'unsatisfiable',
      conflict: 'yanked',
    })
  })
})

describe('supportsPython', () => {
  it.each([
    ['>=3.6,<3.7', true],
    ['==3.12.*', true],
    ['!=3.13.*', true],
    ['~=3.9', true],
    ['>=3.14', false],
    ['==3.13.5', false],
    ['>=3.13,!=3.13.*', false],
    ['==3.8.5', true],
  ])('checks the lower bound of %s on Python 3.13', (range, expected) => {
    expect(supportsPython('3.13', range)).toBe(expected)
  })
})

describe('matchesMarker', () => {
  it.each([
    ["python_version < '3.9'", false],
    ["'3.9' <= python_version", true],
    ["python_full_version < '3.13.1'", true],
    ["python_version in '3.12, 3.13'", true],
    ["sys_platform == 'win32' or os_name == 'posix' and python_version >= '3.10'", true],
    ["(sys_platform == 'win32' or os_name == 'posix') and python_version < '3.10'", false],
    ["platform_machine not in 'arm64 aarch64'", true],
  ])('evaluates %s', (marker, expected) => {
    expect(matchesMarker(marker, linux)).toBe(expected)
  })
})

describe('parseCompatibleWheel', () => {
  it.each([
    ['macosx_13_0_arm64', true],
    ['macosx_13_1_arm64', false],
    ['macosx_14_0_arm64', false],
    ['macosx_10_9_universal2', true],
    ['macosx_10_9_arm64', false],
  ])('checks %s against macOS 13', (tag, expected) => {
    const macos = { ...linux, platform: 'macos' } as const
    expect(parseCompatibleWheel(`demo-1-py3-none-${tag}.whl`, macos) !== null).toBe(expected)
  })

  it.each([
    ['demo-1-py2.py3-none-any.whl', true],
    ['demo-1-py2-none-any.whl', false],
    ['demo-1-cp313-cp313-manylinux_2_28_x86_64.whl', true],
    ['demo-1-cp313-cp313-manylinux_2_34_x86_64.whl', false],
    ['demo-1-cp313-cp313-manylinux_2_17_x86_64.manylinux2014_x86_64.whl', true],
    ['demo-1-cp313-cp313t-manylinux_2_28_x86_64.whl', false],
    ['demo-1-cp39-abi3-manylinux2014_x86_64.whl', true],
    ['demo-1-cp312-cp312-manylinux2014_x86_64.whl', false],
    ['demo-1-cp313-cp313-musllinux_1_2_x86_64.whl', false],
  ])('checks %s against Python 3.13 on Linux', (filename, expected) => {
    expect(parseCompatibleWheel(filename, linux) !== null).toBe(expected)
  })

  it('reads the wheel uv prefers when several fit', async () => {
    const preferred = [
      'demo-1-2-cp313-cp313-manylinux_2_28_x86_64.whl',
      'demo-1-1b-cp313-cp313-manylinux_2_28_x86_64.whl',
      'demo-1-1a-cp313-cp313-manylinux_2_28_x86_64.whl',
      'demo-1-cp313-cp313-manylinux_2_17_x86_64.whl',
      'demo-1-cp313-cp313-manylinux2014_x86_64.whl',
      'demo-1-cp313-cp313-linux_x86_64.whl',
      'demo-1-cp313-none-manylinux_2_17_x86_64.whl',
      'demo-1-cp312-abi3-manylinux_2_28_x86_64.whl',
      'demo-1-py3-none-manylinux_2_17_x86_64.whl',
      'demo-1-cp313-none-any.whl',
      'demo-1-py3-none-any.whl',
    ]
    for (const [index, filename] of preferred.entries()) {
      const requested: string[] = []
      const registry = createPypiRegistry(linux, async url => {
        if (url.endsWith('.metadata')) requested.push(url)
        return url.endsWith('.metadata')
          ? new Response('Name: demo\nVersion: 1')
          : Response.json({
              files: preferred
                .slice(index)
                .toReversed()
                .map(name => ({
                  'filename': name,
                  'url': name,
                  'core-metadata': true,
                  'upload-time': '2026-01-01T00:00:00Z',
                })),
            })
      })
      await resolveDependencies({ name: 'demo', version: '1' }, linux, registry)
      expect(requested).toEqual([`${filename}.metadata`])
    }
  })
})
