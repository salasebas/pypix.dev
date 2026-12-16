import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi, beforeEach } from 'vitest'

const { mockUsePackage, mockUseRepoMeta, fetchNpmDownloadsRange } = vi.hoisted(() => ({
  mockUsePackage: vi.fn(),
  mockUseRepoMeta: vi.fn(),
  fetchNpmDownloadsRange: vi.fn().mockResolvedValue({ downloads: [] }),
}))

mockNuxtImport('usePackage', () => mockUsePackage)
mockNuxtImport('useRepoMeta', () => mockUseRepoMeta)
mockNuxtImport('normalizeGitUrl', () => () => 'https://github.com/test/repo')

vi.mock('~/utils/npm/api', () => ({ fetchNpmDownloadsRange }))

import OgImagePackage from '~/components/OgImage/Package.takumi.vue'

describe('OgImagePackage', () => {
  const baseProps = {
    name: 'test-package',
    version: '1.0.0',
    variant: 'download-chart' as const,
  }

  function setupMocks(
    overrides: {
      stars?: number
      license?: string | null
      packageName?: string
    } = {},
  ) {
    const { stars = 0, license = 'MIT', packageName = 'test-package' } = overrides

    mockUsePackage.mockReturnValue({
      data: ref({
        name: packageName,
        license,
        requestedVersion: {
          version: baseProps.version,
          repository: { url: 'git+https://github.com/test/repo.git' },
        },
      }),
      error: ref(null),
    })

    mockUseRepoMeta.mockReturnValue({
      meta: computed(() => null),
      repoRef: computed(() => ({ owner: 'test', repo: 'repo' })),
      starsLink: computed(() => ''),
      forks: computed(() => 0),
      forksLink: computed(() => ''),
      stars: computed(() => stars),
      refresh: vi.fn().mockResolvedValue(undefined),
    })
  }

  beforeEach(() => {
    fetchNpmDownloadsRange.mockClear()
    mockUsePackage.mockReset()
    mockUseRepoMeta.mockReset()
    vi.restoreAllMocks()
  })

  it('renders the package name', async () => {
    setupMocks({ packageName: 'vue' })

    const component = await mountSuspended(OgImagePackage, {
      props: { ...baseProps, name: 'vue' },
    })

    expect(component.text()).toContain('vue')
  })

  it('shows the resolved release on an unversioned package preview', async () => {
    setupMocks()

    const component = await mountSuspended(OgImagePackage, {
      props: { ...baseProps, version: null },
    })

    expect(component.text()).toContain('v1.0.0')
  })

  describe('license', () => {
    it('renders the license when present', async () => {
      setupMocks({ license: 'MIT' })

      const component = await mountSuspended(OgImagePackage, {
        props: baseProps,
      })

      expect(component.text()).toContain('MIT')
    })

    it('hides the license section when license is missing', async () => {
      setupMocks({ license: null })

      const component = await mountSuspended(OgImagePackage, {
        props: baseProps,
      })

      expect(component.find('[data-testid="license"]').exists()).toBe(false)
    })
  })

  describe('stars', () => {
    it('hides stars section when count is 0', async () => {
      setupMocks({ stars: 0 })

      const component = await mountSuspended(OgImagePackage, {
        props: baseProps,
      })

      expect(component.find('[data-testid="stars"]').exists()).toBe(false)
    })

    it('shows formatted stars when count is positive', async () => {
      setupMocks({ stars: 45200 })

      const component = await mountSuspended(OgImagePackage, {
        props: baseProps,
      })

      expect(component.text()).toContain('45.2K')
    })
  })

  it.each(['download-chart', 'function-tree'] as const)(
    'skips npm downloads and documentation for %s',
    async variant => {
      setupMocks()
      const docs = vi.fn(() => ({ toc: null }))
      registerEndpoint('/api/registry/docs/test-package/v/1.0.0', docs)
      const component = await mountSuspended(OgImagePackage, {
        props: { ...baseProps, variant },
      })
      expect(fetchNpmDownloadsRange).not.toHaveBeenCalled()
      expect(docs).not.toHaveBeenCalled()
      expect(component.find('[data-testid="downloads"]').exists()).toBe(false)
    },
  )

  it('renders nested files from the PyPI distribution without querying npm', async () => {
    setupMocks()
    registerEndpoint('/api/pypi/files/test-package/v/1.0.0', () => ({
      tree: [{ name: 'src', type: 'directory', children: [{ name: 'client.py', type: 'file' }] }],
    }))

    const component = await mountSuspended(OgImagePackage, {
      props: { ...baseProps, variant: 'code-tree' },
    })

    expect(fetchNpmDownloadsRange).not.toHaveBeenCalled()
    expect(component.text()).toContain('client.py')
  })

  it('renders repo info', async () => {
    setupMocks()

    const component = await mountSuspended(OgImagePackage, {
      props: baseProps,
    })

    expect(component.text()).toContain('test/repo')
  })
})
