import { afterEach, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import FacetRow from '~/components/Compare/FacetRow.vue'
import Compare from '~/pages/compare.vue'
import { chooseOption } from '~~/test/nuxt/helpers/select'

const WHEELS: Record<string, { platform?: string; requirements?: string[] }> = {
  app: { requirements: ['shared', 'web', "proxy; extra == 'socks'"] },
  web: { requirements: ['shared', "winonly; sys_platform == 'win32'"] },
  shared: {},
  proxy: {},
  winonly: {},
  alone: {},
  native: { platform: 'win_amd64' },
  broken: {},
}

afterEach(() => {
  vi.unstubAllGlobals()
  useCommandPalette().contextCommands.value = []
})

function stubNetwork() {
  vi.stubGlobal('$fetch', async (url: string) => {
    const name = url.match(/^\/api\/pypi\/package\/(.+)$/)?.[1]
    if (!name) return null
    return {
      name,
      requestedVersion: { version: '1' },
      time: {},
      versions: {},
      pypi: { requirements: [], extras: name === 'app' ? ['socks'] : [] },
    }
  })
  const request = vi.fn<typeof fetch>(async input => {
    const url = String(input)
    const index = url.match(/^https:\/\/pypi\.org\/simple\/(.+)\/$/)?.[1]
    if (index) {
      const filename = `${index}-1-py3-none-${WHEELS[index]?.platform ?? 'any'}.whl`
      return Response.json({
        files: [
          {
            filename,
            'url': `https://files.pythonhosted.org/${filename}`,
            'core-metadata': true,
            'upload-time': '2026-01-01T00:00:00Z',
          },
        ],
      })
    }
    const name = url.match(/\.org\/([^-]+)-1-/)?.[1] ?? ''
    if (name === 'broken') return new Response(null, { status: 503 })
    const requirements = WHEELS[name]?.requirements ?? []
    const headers = [
      `Name: ${name}`,
      'Version: 1',
      ...requirements.map(item => `Requires-Dist: ${item}`),
    ]
    return new Response(headers.join('\n'))
  })
  vi.stubGlobal('fetch', request)
  return request
}

async function mountComparison(query: string) {
  const wrapper = await mountSuspended(Compare, { route: `/compare?${query}` })
  const readTotals = () =>
    wrapper
      .getComponent(FacetRow)
      .props('values')
      .map(value => value?.display)
  await vi.waitFor(() => expect(wrapper.find('form button[type="submit"]').exists()).toBe(true))
  return { wrapper, readTotals }
}

it('resolves on demand and separates an empty graph from graphs without a count', async () => {
  const request = stubNetwork()
  const { wrapper, readTotals } = await mountComparison(
    'packages=app@1,alone@1,native@1,broken@1,__no_dependency__&facets=totalDependencies&date=2026-06-30',
  )
  await vi.waitFor(() => expect(readTotals()).toHaveLength(5))
  expect(readTotals()).toEqual([...Array<string>(4).fill('Not calculated'), '0'])
  expect(request).not.toHaveBeenCalled()

  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(readTotals()).toEqual(['2', '0', 'No solution', 'Incomplete', '0']))
  const status = wrapper.get('form [role="status"]').text()
  expect(status).toContain('native has no compatible version')
  expect(status).toContain('broken@1')
  expect(wrapper.vm.$router.currentRoute.value.query).toMatchObject({
    python: '3.14',
    platform: 'linux',
    date: '2026-06-30',
  })
  wrapper.unmount()
})

it('discards totals when the environment changes and restores the choice from the URL', async () => {
  stubNetwork()
  const { wrapper, readTotals } = await mountComparison(
    'packages=app@1,native@1&facets=totalDependencies&date=2026-06-30',
  )
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(readTotals()).toEqual(['2', 'No solution']))

  await chooseOption(wrapper, '#resolution-platform', 'Windows x86-64')
  await vi.waitFor(() => expect(readTotals()).toEqual(['Not calculated', 'Not calculated']))
  await wrapper.get('form [data-slot="collapsible-trigger"]').trigger('click')
  await wrapper.get('form input[type="checkbox"]').setValue(true)
  await vi.waitFor(() =>
    expect(wrapper.vm.$router.currentRoute.value.query).toMatchObject({
      platform: 'windows',
      extras: 'socks',
    }),
  )
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(readTotals()).toEqual(['4', '0']))
  const { fullPath } = wrapper.vm.$router.currentRoute.value
  wrapper.unmount()

  const reloaded = await mountComparison(fullPath.split('?')[1]!)
  expect(reloaded.wrapper.get('#resolution-platform').text()).toBe('Windows x86-64')
  expect(reloaded.wrapper.get('form input[type="checkbox"]').element).toHaveProperty(
    'checked',
    true,
  )
  reloaded.wrapper.unmount()
})
