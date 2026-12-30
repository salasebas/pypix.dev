import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PackageHeader from '~/components/Package/Header.vue'

const packageWithDocs = {
  'name': 'requests',
  'dist-tags': {},
  'versions': {},
  'documentation': 'https://requests.readthedocs.io/',
}

function mountHeader(pkg: Omit<typeof packageWithDocs, 'documentation'>) {
  return mountSuspended(PackageHeader, {
    props: {
      pkg,
      resolvedVersion: '2.32.5',
      page: 'main',
      versionUrlPattern: '/package/requests/v/{version}',
    },
  })
}

describe('PackageHeader', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('links docs to the documentation published by the project', async () => {
    const wrapper = await mountHeader(packageWithDocs)

    const docs = wrapper.find('nav a[aria-keyshortcuts="d"]')
    expect(docs.text()).toContain('docs')
    expect(docs.attributes('href')).toBe('https://requests.readthedocs.io/')
    expect(docs.attributes('target')).toBe('_blank')
    wrapper.unmount()
  })

  it('hides docs when the project publishes no documentation link', async () => {
    const { documentation: _, ...packageWithoutDocs } = packageWithDocs
    const wrapper = await mountHeader(packageWithoutDocs)

    expect(wrapper.find('nav').text()).toContain('code')
    expect(wrapper.find('nav').text()).not.toContain('docs')
    wrapper.unmount()
  })

  it('opens the published documentation in a new tab with the d shortcut', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const shortcuts = await mountSuspended({
      setup() {
        initKeyShortcuts()
        return () => null
      },
    })
    const wrapper = await mountHeader(packageWithDocs)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }))

    expect(open).toHaveBeenCalledExactlyOnceWith(
      'https://requests.readthedocs.io/',
      '_blank',
      expect.stringContaining('noreferrer'),
    )
    wrapper.unmount()
    shortcuts.unmount()
  })

  it('keeps package identity and navigation visible while package metadata is loading', async () => {
    const component = await mountSuspended(PackageHeader, {
      props: {
        pkg: null,
        packageName: 'zod',
        resolvedVersion: '4.1.13',
        displayVersion: null,
        latestVersion: null,
        provenanceData: null,
        provenanceStatus: 'idle',
        page: 'main',
        versionUrlPattern: '/package/zod/v/{version}',
      },
    })

    expect(component.find('h1').text()).toContain('zod')
    expect(component.find('nav').text()).toContain('main')
    expect(component.find('nav').text()).toContain('code')
  })

  it('does not show PyPI admin actions on the public package header', async () => {
    const wrapper = await mountSuspended(PackageHeader, {
      props: {
        pkg: null,
        packageName: 'requests',
        resolvedVersion: '2.32.3',
        displayVersion: null,
        latestVersion: null,
        provenanceData: null,
        provenanceStatus: 'idle',
        page: 'main',
        versionUrlPattern: '/package/requests/v/{version}',
      },
    })

    expect(wrapper.text()).not.toContain('Manage project')
    expect(wrapper.text()).not.toContain('Publishing guide')
    expect(wrapper.text()).not.toContain('Configure Trusted Publisher')

    const links = wrapper.findAll('a').map(link => link.attributes('href'))
    expect(links).not.toContain('https://pypi.org/manage/project/requests/')
    expect(links).not.toContain('/publishing')
  })
})
