import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('defineCachedFunction', (fn: Function) => fn)

const { getPypiProjectCacheKey, transformPypiProject } = await import('#server/utils/pypi-package')

describe('transformPypiProject', () => {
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
    expect(transformed.time.modified).toBe('2025-12-02T02:01:00.000Z')
    expect(transformed.time['0.0.1b11']).toBe('2025-12-02T02:01:00.000Z')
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
        unpackedSize: 84_300,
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
