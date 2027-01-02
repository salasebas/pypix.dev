import { afterEach, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import FacetCard from '~/components/Compare/FacetCard.vue'
import FacetRow from '~/components/Compare/FacetRow.vue'
import Compare from '~/pages/compare.vue'
import { transformPypiProject } from '../../../server/utils/pypi-package'
import requests from '../../fixtures/pypi/requests-2.32.5.json'
import { chooseOption } from '~~/test/nuxt/helpers/select'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useCommandPalette().contextCommands.value = []
})

it('reloads the selected versions and exports their facts in column order', async () => {
  vi.stubGlobal(
    '$fetch',
    async (url: string, options?: { query?: { version?: string; history?: string } }) => {
      if (url !== '/api/pypi/package/requests') return null
      const version = options?.query?.version
      const project = {
        ...requests,
        releases:
          options?.query?.history === 'all'
            ? {
                '2.32.4': [{ upload_time: '2025-06-09' }],
                '2.32.3': [{ upload_time: '2024-05-29' }],
              }
            : undefined,
      }
      return transformPypiProject(
        project,
        version,
        'all',
        version === '2.32.5'
          ? requests
          : {
              info: {
                name: 'requests',
                version: version ?? '',
                requires_python: '>=3.8',
                provides_extra: ['socks'],
              },
              urls: [{ upload_time: '2025-06-09' }],
              vulnerabilities: [],
            },
      )
    },
  )
  const wrapper = await mountSuspended(Compare, {
    route:
      '/compare?packages=requests@2.32.5,requests@2.32.4&facets=engines,extras,vulnerabilities',
  })
  await vi.waitFor(() =>
    chooseOption(wrapper, '[aria-label="Version for requests, column 2"]', '2.32.3'),
  )
  const router = wrapper.vm.$router
  await vi.waitFor(() =>
    expect(router.currentRoute.value.query).toMatchObject({
      packages: 'requests@2.32.5,requests@2.32.3',
      facets: 'engines,extras,vulnerabilities',
    }),
  )
  const route = router.currentRoute.value.fullPath
  wrapper.unmount()
  const reloaded = await mountSuspended(Compare, { route })
  await vi.waitFor(() => expect(reloaded.text()).toContain('Python >=3.8'))
  for (const view of [FacetRow, FacetCard]) {
    const text = reloaded
      .findAllComponents(view)
      .map(component => component.text())
      .join(' ')
    expect(text).toContain('Python >=3.9')
    expect(text).toContain('Python >=3.8')
    expect(text).toContain('security, socks, use-chardet-on-py3')
  }
  let clipboard = ''
  vi.spyOn(document, 'execCommand').mockImplementation(() => {
    clipboard = document.getSelection()?.toString() ?? ''
    return true
  })
  vi.spyOn(navigator.clipboard, 'write').mockImplementation(async items => {
    const blob = await items[0]!.getType('text/plain')
    clipboard = await blob.text()
  })
  await reloaded.get('button[aria-label="copy"]').trigger('click')
  await vi.waitFor(() => expect(clipboard).toContain('requests@2.32.3'))
  const markdown = clipboard.replace(/ +/g, ' ')
  expect(markdown).toContain('| requests@2.32.5 | requests@2.32.3 |')
  expect(markdown).toContain('| Requires Python | Python >=3.9 | Python >=3.8 |')
  expect(markdown).toContain('| Extras | security, socks, use-chardet-on-py3 | socks |')
  expect(markdown).toContain('| Advisories | 1 | 0 |')
  reloaded.unmount()
})

it('can replace an unavailable pin without another column supplying its history', async () => {
  vi.stubGlobal('$fetch', async (url: string, options?: { query?: { version?: string } }) => {
    if (url === '/api/pypi/package/requests') return transformPypiProject(requests)
    if (url !== '/api/pypi/package/pywin32') return null
    const version = options?.query?.version
    if (version === '9999') throw Object.assign(new Error('Missing release'), { statusCode: 404 })
    return transformPypiProject(
      {
        info: { name: 'pywin32', version: '311' },
        releases: {
          '308': [{ upload_time: '2024-10-12' }],
          '311': [{ upload_time: '2025-07-14' }],
        },
      },
      version,
      'all',
    )
  })
  const wrapper = await mountSuspended(Compare, {
    route: '/compare?packages=__no_dependency__,pywin32@9999&packages=requests@2.32.5',
  })
  const select = '[aria-label="Version for pywin32, column 1"]'
  await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toContain('pywin32@9999'))
  await vi.waitFor(() => expect(wrapper.get(select).text()).toBe('9999 · Unavailable'))
  await wrapper.get(select).trigger('click')
  expect(wrapper.findAll('[role="option"]').map(option => option.text())).toEqual([
    'Latest',
    '9999 · Unavailable',
    '311',
    '308',
  ])
  await wrapper.get(select).trigger('click')
  await chooseOption(wrapper, select, '311')
  await vi.waitFor(() =>
    expect(wrapper.vm.$router.currentRoute.value.query.packages).toBe(
      'pywin32@311,requests@2.32.5,__no_dependency__',
    ),
  )
  await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(false))
  wrapper.unmount()
})
