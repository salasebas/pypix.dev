import { NuxtPage } from '#components'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { SlimPackument } from '#shared/types/npm-registry'
import { getQuery } from 'h3'

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Build a mock response payload matching the local PyPI package endpoint shape.
 */
function makeVersionData(
  versions: string[],
  distTags: Record<string, string>,
  time?: Record<string, string>,
) {
  const versionTimes =
    time ?? Object.fromEntries(versions.map((v, i) => [v, new Date(2024, 0, 15 - i).toISOString()]))

  return {
    '_id': 'test-package',
    'name': 'test-package',
    'dist-tags': distTags,
    'time': versionTimes,
    'requestedVersion': null,
    'versions': Object.fromEntries(
      versions.map(version => [
        version,
        {
          version,
          tags: [],
          hasProvenance: false,
          trustLevel: 'none',
        },
      ]),
    ),
  } as SlimPackument
}

/**
 * Next response to return from the PyPI package endpoint mock.
 * Set this before mounting the page.
 */
const requestedHistory = vi.fn()
const requestedReadme = vi.fn()
let nextFetchResponse: ReturnType<typeof makeVersionData> | null = null

async function mountPage(route = '/package/test-package/versions') {
  const component = await mountSuspended(NuxtPage, { route })
  onTestFinished(() => component.unmount())
  return component
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('package versions page', () => {
  beforeEach(() => {
    nextFetchResponse = null
    requestedHistory.mockClear()
    requestedReadme.mockClear()
    registerEndpoint('/api/pypi/readme/test-package', () => {
      requestedReadme()
      return { html: 'Local README', mdExists: true, toc: [], playgroundLinks: [] }
    })
    registerEndpoint('/api/pypi/package/test-package', event => {
      requestedHistory(getQuery(event).history)
      return nextFetchResponse ?? makeVersionData([], {})
    })
    clearNuxtData()
  })

  describe('basic rendering', () => {
    it('renders the package name in the header', async () => {
      nextFetchResponse = makeVersionData(['1.0.0'], { latest: '1.0.0' })
      const component = await mountPage()
      await vi.waitFor(() => expect(component.text()).toContain('1.0.0'))
      expect(component.text()).toContain('test-package')
    })

    it('renders "Version History" section with total count', async () => {
      nextFetchResponse = makeVersionData(['2.0.0', '1.0.0'], { latest: '2.0.0' })
      const component = await mountPage()
      await vi.waitFor(() => {
        expect(component.text()).toContain('Version History')
        expect(component.text()).toContain('(2)')
      })
    })
  })

  describe('current tags section', () => {
    it('renders latest version in the featured card', async () => {
      nextFetchResponse = makeVersionData(['2.0.0', '1.0.0'], { latest: '2.0.0' })
      const component = await mountPage()
      await vi.waitFor(() => {
        expect(component.text()).toContain('latest')
        expect(component.text()).toContain('2.0.0')
      })
    })

    it('renders non-latest dist-tags in compact list', async () => {
      nextFetchResponse = makeVersionData(['2.0.0', '1.0.0', '1.0.0-beta.1'], {
        latest: '2.0.0',
        stable: '1.0.0',
        beta: '1.0.0-beta.1',
      })
      const component = await mountPage()
      await vi.waitFor(() => {
        expect(component.text()).toContain('stable')
        expect(component.text()).toContain('beta')
      })
    })
  })

  describe('version history groups', () => {
    it('renders group headers for each major version', async () => {
      nextFetchResponse = makeVersionData(['2.1.0', '2.0.0', '1.0.0'], { latest: '2.1.0' })
      const component = await mountPage()
      await vi.waitFor(() => {
        expect(component.text()).toContain('2.x')
        expect(component.text()).toContain('1.x')
      })
    })

    it('groups 0.x versions by major.minor (not just major)', async () => {
      nextFetchResponse = makeVersionData(['0.10.1', '0.10.0', '0.9.0'], { latest: '0.10.1' })
      const component = await mountPage()
      await vi.waitFor(() => {
        expect(component.text()).toContain('0.10.x')
        expect(component.text()).toContain('0.9.x')
      })
    })
  })

  describe('group expand / collapse', () => {
    it('expands a group and shows version rows on click', async () => {
      nextFetchResponse = makeVersionData(['1.1.0', '1.0.0'], { latest: '1.1.0' })
      const component = await mountPage()
      await vi.waitFor(() => expect(component.text()).toContain('1.x'))

      const header = component.find('button[aria-expanded="false"]')
      await header.trigger('click')

      await vi.waitFor(() => {
        expect(header.attributes('aria-expanded')).toBe('true')
      })
    })

    it('fetches the full history exactly once, including yanked release metadata', async () => {
      nextFetchResponse = makeVersionData(['2.0.0', '1.0.0'], { latest: '2.0.0' })

      nextFetchResponse.versions['2.0.0']!.deprecated = 'Broken wheel'
      const component = await mountPage()

      await vi.waitFor(() => expect(component.find('[title="Broken wheel"]').exists()).toBe(true))
      expect(component.get('[title="Broken wheel"]').text()).toBe('Yanked')
      expect(requestedHistory.mock.calls).toEqual([['all']])
      expect(requestedReadme).not.toHaveBeenCalled()
    })
  })

  it('loads the README after leaving history and reuses prefetched Markdown when copying', async () => {
    nextFetchResponse = makeVersionData(['2.0.0'], { latest: '2.0.0' })
    const markdown = vi.fn(() => ({ markdown: '# Local README' }))
    registerEndpoint('/api/pypi/readme/markdown/test-package', markdown)
    const write = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue()
    onTestFinished(() => write.mockRestore())
    const component = await mountPage()
    await vi.waitFor(() => expect(component.text()).toContain('2.0.0'))
    await component.vm.$router.push('/package/test-package')
    await vi.waitFor(() => expect(component.text()).toContain('Local README'))
    const button = component.get('[aria-label="Copy README"]')
    await button.trigger('mouseenter')
    await button.trigger('click')
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())
    const blob = await write.mock.calls[0]![0][0]!.getType('text/plain')
    expect(await blob.text()).toBe('# Local README')
    await button.trigger('click')
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2))
    expect(markdown).toHaveBeenCalledOnce()

    await component.vm.$router.push('/package/test-package/versions')
    await vi.waitFor(() => expect(component.text()).toContain('Version History'))
    expect(requestedReadme).toHaveBeenCalledOnce()
  })

  it('copies the README for the active version after navigating in both directions', async () => {
    const releases = ['2.0.0', '1.0.0']
    const data = makeVersionData(releases, { latest: '2.0.0' })
    registerEndpoint('/api/pypi/package/test-package', event => ({
      ...data,
      requestedVersion: { version: getQuery(event).version, dist: {} },
    }))
    const descriptions = new Map([
      ['1.0.0', 'Original guide'],
      ['2.0.0', 'Updated guide'],
    ])
    const gate = Promise.withResolvers<void>()
    registerEndpoint('/api/pypi/readme/test-package', async event => {
      const version = String(getQuery(event).version)
      if (version === '2.0.0') await gate.promise
      return { html: descriptions.get(version), mdExists: true, toc: [], playgroundLinks: [] }
    })
    registerEndpoint('/api/pypi/readme/markdown/test-package', event => ({
      markdown: descriptions.get(String(getQuery(event).version)),
    }))
    const write = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue()
    onTestFinished(() => write.mockRestore())
    const component = await mountPage('/package/test-package/v/1.0.0')
    async function checkReadme(version: string) {
      await vi.waitFor(() => expect(component.text()).toContain('test-package==' + version))
      await vi.waitFor(() =>
        expect(component.get('#readme').text()).toContain(descriptions.get(version)),
      )
      write.mockClear()
      await component.get('#readme button').trigger('click')
      await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())
      const blob = await write.mock.calls[0]![0][0]!.getType('text/plain')
      expect(await blob.text()).toBe(descriptions.get(version))
    }

    await checkReadme('1.0.0')
    await component.vm.$router.push('/package/test-package/v/2.0.0')
    await vi.waitFor(() => expect(component.text()).toContain('test-package==2.0.0'))
    expect(component.get('#readme').text()).not.toContain('Original guide')
    expect(component.find('#readme button').exists()).toBe(false)
    gate.resolve()
    await checkReadme('2.0.0')
    await component.vm.$router.push('/package/test-package/v/1.0.0')
    await checkReadme('1.0.0')
  })

  describe('version filter', () => {
    it('filters groups by substring match', async () => {
      // Use versions where the filter string "1.0" is unique to the 1.x group
      nextFetchResponse = makeVersionData(['3.0.0', '2.0.0', '1.0.0'], { latest: '3.0.0' })
      const component = await mountPage()
      await vi.waitFor(() => {
        expect(component.text()).toContain('1.x')
        expect(component.text()).toContain('2.x')
        expect(component.text()).toContain('3.x')
      })

      const input = component.find('input[autocomplete="off"]')
      await input.setValue('1.0')

      await vi.waitFor(() => {
        expect(component.text()).toContain('1.x')
        expect(component.text()).not.toContain('2.x')
        expect(component.text()).not.toContain('3.x')
      })
    })
  })
})
