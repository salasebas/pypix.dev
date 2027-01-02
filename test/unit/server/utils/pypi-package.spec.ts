import requests from '../../../fixtures/pypi/requests-2.32.5.json'
import fastapi from '../../../fixtures/pypi/fastapi-0.115.12.json'
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('defineCachedFunction', (fn: Function) => fn)

const { compactPypiProject, getPypiProjectCacheKey, transformPypiProject } =
  await import('#server/utils/pypi-package')

describe('transformPypiProject', () => {
  it('uses Requests 2.32.5 metadata while retaining current project ownership', () => {
    const project = {
      info: { name: 'requests', version: '2.34.2', requires_python: '>=3.10', summary: 'Latest' },
      ownership: { organization: 'current', roles: [] },
      vulnerabilities: [],
    }
    const result = transformPypiProject(project, '2.32.5', 'recent', requests)
    expect(result.requestedVersion?.engines?.python).toBe('>=3.9')
    expect(result.description).toBe('Python HTTP for Humans.')
    expect(result.pypi?.ownership?.organization).toBe('current')
    expect(
      result.pypi?.requirements?.filter(item => !item.optional).map(item => item.name),
    ).toEqual(['charset_normalizer', 'idna', 'urllib3', 'certifi'])
    expect(result.pypi?.requirements?.filter(item => item.optional)).toHaveLength(2)
    expect(result.pypi?.advisories).toHaveLength(1)
    expect(result.pypi?.advisories?.[0]?.ids).toContain('CVE-2026-25645')
    expect(result.pypi?.advisories?.[0]?.fixedIn).toEqual(['2.33.0'])
    expect(result.pypi?.distributionSize).toBe(134517)
    expect(result.requestedVersion?.dist.unpackedSize).toBeUndefined()
    expect(result.time['2.32.5']).toBe('2025-08-18T20:46:00.542304Z')
  })

  it.each([
    [
      'the selected release',
      { Documentation: 'https://docs.example.org/2/' },
      'https://docs.example.org/2/',
    ],
    [
      'a lowercase label',
      { documentation: 'https://docs.example.org/' },
      'https://docs.example.org/',
    ],
    ['the short label', { Docs: 'https://docs.example.org/' }, 'https://docs.example.org/'],
    ['no label', { Homepage: 'https://example.org/' }, undefined],
    ['an unsafe scheme', { Documentation: 'javascript:void(0)' }, undefined],
  ] as const)('exposes the documentation link from %s', (_, project_urls, expected) => {
    const project = {
      info: {
        name: 'demo',
        version: '3',
        project_urls: { Documentation: 'https://docs.example.org/latest/' },
      },
    }
    const release = { info: { name: 'demo', version: '2', project_urls }, urls: [{}] }

    expect(transformPypiProject(project, '2', 'recent', release).documentation).toBe(expected)
  })

  it.each([
    ['Changelog', 'https://example.org/changes'],
    ['Release notes', 'https://example.org/changes'],
    ["What's New", 'https://example.org/changes'],
  ])('exposes the changelog published as %s', (label, url) => {
    const result = transformPypiProject({
      info: { name: 'demo', version: '1', project_urls: { [label]: url } },
      urls: [{}],
    })
    expect(result.changelog).toBe(url)
  })

  it.each([
    [{ Homepage: 'https://codeberg.org/acme/demo' }, 'https://codeberg.org/acme/demo'],
    [{ Homepage: 'https://demo.example.org/' }, undefined],
    [
      { Homepage: 'https://github.com/acme/site', Source: 'https://hg.example.org/demo' },
      'https://hg.example.org/demo',
    ],
  ])('resolves the source repository from %o', (project_urls, expected) => {
    const result = transformPypiProject({
      info: { name: 'demo', version: '1', project_urls },
      urls: [{}],
    })
    expect(result.repository?.url).toBe(expected)
  })

  it('preserves nested extras and conditional constraints from FastAPI', () => {
    const result = transformPypiProject(fastapi)
    expect(result.pypi?.extras).toEqual(['standard', 'all'])
    expect(result.pypi?.requirements).toContainEqual({
      name: 'fastapi-cli',
      raw: 'fastapi-cli[standard]>=0.0.5; extra == "standard"',
      optional: true,
    })
  })

  it.each([
    ['demo @ https://example.org/demo.whl;extra=1 ; sys_platform == "extra"', false],
    ['demo @ https://example.org/demo.whl ; "dev" == extra', true],
    ['demo; extra != "docs"', false],
    ['demo; "docs" != extra', false],
    ['demo; extra != ""', true],
    ['demo; extra == "docs" or sys_platform == "linux"', false],
    ['demo; (extra == "docs" or "test" == extra) and python_version >= "3.8"', true],
    ['demo; extra == "dev" and (extra != "docs" or sys_platform == "linux")', true],
    ['demo; extra in "docs"', false],
    ['demo; "docs" in extra', true],
    ['demo; extra not in "docs"', true],
  ] as const)('classifies %s as optional=%s', (raw, optional) => {
    const result = transformPypiProject({
      info: { name: 'example', version: '1', requires_dist: [raw] },
      urls: [{}],
    })
    expect(result.pypi?.requirements).toEqual([{ name: 'demo', raw, optional }])
  })

  it('keeps missing metadata distinct from explicit empty lists', () => {
    const info = { name: 'demo', version: '1', project_urls: { Source: 'javascript:void(0)' } }
    const urls = [{ packagetype: 'sdist' }]
    const unknown = transformPypiProject({ info, urls })
    expect(unknown.pypi?.requirements).toBeNull()
    expect(unknown.pypi?.advisories).toBeNull()
    expect(unknown.repository).toBeUndefined()
    expect(unknown.pypi?.urls).toEqual({})
    const empty = transformPypiProject({
      info: { ...info, requires_dist: [] },
      urls,
      vulnerabilities: [],
    })
    expect(empty.pypi?.requirements).toEqual([])
    expect(empty.pypi?.advisories).toEqual([])
  })

  it('omits an advisory when all its sources have been withdrawn', () => {
    const release = {
      ...requests,
      vulnerabilities: requests.vulnerabilities.map(({ id, aliases }) => ({
        id,
        aliases,
        withdrawn: '2026-12-01T00:00:00Z',
      })),
    }
    expect(transformPypiProject(release).pypi?.advisories).toEqual([])
  })

  it('merges transitive aliases and uses only active sources for summaries and fixes', () => {
    const result = transformPypiProject({
      info: { name: 'demo', version: '1' },
      urls: [{}],
      vulnerabilities: [
        { id: 'A', summary: 'Current', fixed_in: ['2'] },
        { id: 'B', summary: 'Retracted', withdrawn: '2025-01-01', fixed_in: ['3'] },
        { id: 'C', aliases: ['B', 'A'] },
      ],
    })
    expect(result.pypi?.advisories).toMatchObject([
      {
        summary: 'Current',
        fixedIn: ['2'],
        sources: expect.arrayContaining([
          expect.objectContaining({ id: 'B', withdrawn: '2025-01-01' }),
        ]),
      },
    ])
  })

  it('keeps mixed yanks available and dates them by first upload after compaction', () => {
    const files = [
      { packagetype: 'sdist', yanked: true, upload_time: '2025-02-01' },
      { packagetype: 'bdist_wheel', upload_time: '2025-01-01', size: 64738 },
    ]
    const project = {
      info: { name: 'demo', version: '2', summary: 'Latest' },
      releases: { '1': files },
    }
    compactPypiProject(project)
    const history = transformPypiProject(project, '1')
    expect(history.description).toBeUndefined()
    expect(history.time['1']).toBe('2025-01-01')
    expect(history.versions['1']?.deprecated).toBeUndefined()
    const selected = transformPypiProject(project, '1', 'recent', {
      info: { name: 'demo', version: '1' },
      urls: files,
    })
    expect(selected.requestedVersion?.deprecated).toBeUndefined()
    expect(selected.pypi?.distributionSize).toBe(64738)
  })

  it('maps PyPI JSON metadata into the package page data contract', () => {
    const transformed = transformPypiProject(
      {
        info: {
          name: 'better-auth',
          version: '0.0.1b11',
          summary: 'API Reference for your Better Auth Instance',
          description: '# better-auth\n\nGenerated Python client.',
          description_content_type: 'text/markdown',
          author: 'Chasen Gao',
          author_email: 'chasenspace@gmail.com',
          home_page: '',
          license: 'MIT',
          keywords: 'OpenAPI, OpenAPI-Generator, Better Auth',
          requires_python: '>=3.9',
          project_urls: {
            Repository: 'https://github.com/chasenlab/better-auth-python',
            Issues: 'https://github.com/chasenlab/better-auth-python/issues',
          },
        },
        releases: {
          '0.0.1b10': [
            {
              filename: 'better_auth-0.0.1b10.tar.gz',
              packagetype: 'sdist',
              python_version: 'source',
              size: 82_000,
              upload_time_iso_8601: '2025-12-02T01:00:00.000Z',
              url: 'https://files.pythonhosted.org/packages/better_auth-0.0.1b10.tar.gz',
              digests: { sha256: 'old-sha' },
            },
          ],
          '0.0.1b11': [
            {
              filename: 'better_auth-0.0.1b11-py3-none-any.whl',
              packagetype: 'bdist_wheel',
              python_version: 'py3',
              size: 195_400,
              upload_time_iso_8601: '2025-12-02T02:00:00.000Z',
              url: 'https://files.pythonhosted.org/packages/better_auth-0.0.1b11-py3-none-any.whl',
              digests: { sha256: 'wheel-sha' },
            },
            {
              filename: 'better_auth-0.0.1b11.tar.gz',
              packagetype: 'sdist',
              python_version: 'source',
              size: 84_300,
              upload_time_iso_8601: '2025-12-02T02:01:00.000Z',
              url: 'https://files.pythonhosted.org/packages/better_auth-0.0.1b11.tar.gz',
              digests: { sha256: 'sdist-sha' },
            },
          ],
        },
        urls: [],
      },
      '0.0.1b11',
    )

    expect(transformed.name).toBe('better-auth')
    expect(transformed.description).toBe('API Reference for your Better Auth Instance')
    expect(transformed['dist-tags'].latest).toBe('0.0.1b11')
    expect(transformed.time.created).toBe('2025-12-02T01:00:00.000Z')
    expect(transformed.time.modified).toBe('2025-12-02T02:00:00.000Z')
    expect(transformed.time['0.0.1b11']).toBe('2025-12-02T02:00:00.000Z')
    expect(transformed.license).toBe('MIT')
    expect(transformed.keywords).toEqual(['OpenAPI', 'OpenAPI-Generator', 'Better Auth'])
    expect(transformed.repository?.url).toBe(
      'git+https://github.com/chasenlab/better-auth-python.git',
    )
    expect(transformed.bugs?.url).toBe('https://github.com/chasenlab/better-auth-python/issues')
    expect(transformed.author).toEqual({
      name: 'Chasen Gao',
      email: 'chasenspace@gmail.com',
    })
    expect(transformed.maintainers).toBeUndefined()
    expect(transformed.requestedVersion).toMatchObject({
      name: 'better-auth',
      version: '0.0.1b11',
      description: 'API Reference for your Better Auth Instance',
      dist: {
        tarball: 'https://files.pythonhosted.org/packages/better_auth-0.0.1b11.tar.gz',
        shasum: 'sdist-sha',
      },
      engines: {
        python: '>=3.9',
      },
    })
    expect(transformed.versions['0.0.1b11']).toMatchObject({
      version: '0.0.1b11',
      hasProvenance: false,
      trustLevel: 'none',
    })
    expect(transformed.versions['0.0.1b11']).not.toHaveProperty('license')
    expect(transformed.requestedVersion).not.toHaveProperty('license')
    expect(transformed.requestedVersion).not.toHaveProperty('readme')
  })

  it('keeps the latest and selected releases outside the five newest uploads', () => {
    const project = {
      info: { name: 'demo', version: '2.0' },
      releases: {
        '0.1': [{ upload_time: '2020-01-01' }],
        '1.0': [{ upload_time: '2021-01-01', yanked: true, yanked_reason: 'Broken wheel' }],
        '2.0': [{ upload_time: '2022-01-01' }],
        '3.0a1': [{ upload_time: '2023-01-01' }],
        '3.0a2': [{ upload_time: '2023-01-02' }],
        '3.0a3': [{ upload_time: '2023-01-03' }],
        '3.0a4': [{ upload_time: '2023-01-04' }],
        '3.0a5': [{ upload_time: '2023-01-05' }],
        '3.0a6': [],
      },
    }
    const summary = transformPypiProject(project, '1.0')
    expect(Object.keys(summary.versions)).toEqual([
      '3.0a5',
      '3.0a4',
      '3.0a3',
      '3.0a2',
      '3.0a1',
      '2.0',
      '1.0',
    ])
    expect(summary.requestedVersion?.deprecated).toBe('Broken wheel')
    expect(summary.time).toMatchObject({
      'created': '2020-01-01',
      'modified': '2023-01-05',
      '1.0': '2021-01-01',
      '2.0': '2022-01-01',
    })
    expect(summary.time['0.1']).toBeUndefined()
    const full = transformPypiProject(project, 'latest', 'all')
    expect(full.requestedVersion?.version).toBe('2.0')
    expect(full.time['0.1']).toBe('2020-01-01')
    expect(full.versions['0.1']?.version).toBe('0.1')
    expect(full.versions['3.0a6']).toBeUndefined()
    expect(transformPypiProject(project, '3.0a6').requestedVersion).toBeNull()
  })

  it('returns null requestedVersion when the requested PyPI release does not exist', () => {
    const transformed = transformPypiProject(
      {
        info: { name: 'better-auth', version: '0.0.1b11' },
        releases: {},
        urls: [],
      },
      '9.9.9',
    )

    expect(transformed.requestedVersion).toBeNull()
  })

  it('maps yanked PyPI releases to deprecated version metadata', () => {
    const transformed = transformPypiProject(
      {
        info: { name: 'demo', version: '1.0.0' },
        releases: {
          '1.0.0': [
            {
              filename: 'demo-1.0.0.tar.gz',
              upload_time_iso_8601: '2024-01-01T00:00:00.000Z',
              yanked: true,
              yanked_reason: 'Bad wheel metadata',
            },
          ],
        },
        urls: [],
      },
      '1.0.0',
    )

    expect(transformed.versions['1.0.0']?.deprecated).toBe('Bad wheel metadata')
    expect(transformed.requestedVersion?.deprecated).toBe('Bad wheel metadata')
    expect(transformed.securityVersions).toBeUndefined()
  })
})

describe('getPypiProjectCacheKey', () => {
  it('normalizes PyPI project cache keys using PEP 503 rules', () => {
    expect(getPypiProjectCacheKey(' Requests ')).toBe('requests')
    expect(getPypiProjectCacheKey('zope.interface')).toBe('zope-interface')
    expect(getPypiProjectCacheKey('my_package.name')).toBe('my-package-name')
  })
})
