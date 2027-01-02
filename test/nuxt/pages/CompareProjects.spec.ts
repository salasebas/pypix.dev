import { createError } from 'h3'
import { afterEach, expect, it, vi } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import FacetRow from '~/components/Compare/FacetRow.vue'
import ProjectRow from '~/components/Compare/ProjectRow.vue'
import Compare from '~/pages/compare.vue'
import { transformPypiProject } from '../../../server/utils/pypi-package'
import requests from '../../fixtures/pypi/requests-2.32.5.json'

type Reply = (name: string) => unknown

const cleanups: (() => void)[] = []

function stubPypi(names: string[], { status, weekly }: { status: Reply; weekly: Reply }) {
  const request = $fetch
  vi.stubGlobal('$fetch', async (url: string, options?: { query?: { version?: string } }) => {
    if (/^\/api\/pypi\/(?:status|stats)\//.test(url)) return request(url, options)
    const name = url.match(/^\/api\/pypi\/package\/(.+)/)?.[1]
    if (!name) return null
    return transformPypiProject({
      ...requests,
      info: { ...requests.info, name, version: options?.query?.version ?? '1.0' },
    })
  })
  const calls: string[] = []
  for (const name of names) {
    cleanups.push(
      registerEndpoint(`/api/pypi/status/${name}`, async () => {
        calls.push(`status ${name}`)
        return { status: await status(name) }
      }),
      registerEndpoint(`/api/pypi/stats/${name}/recent`, async () => {
        calls.push(`stats ${name}`)
        return {
          series: 'recent',
          refreshedAt: Date.UTC(2026, 0, 3),
          stale: false,
          data: { last_day: 999, last_week: await weekly(name), last_month: 999 },
        }
      }),
    )
  }
  return calls
}

function fail(): never {
  throw createError({ statusCode: 503 })
}

async function mountCompare(packages: string) {
  const wrapper = await mountSuspended(Compare, {
    route: `/compare?packages=${packages}&facets=engines`,
  })
  const rows = () =>
    wrapper.findAllComponents(ProjectRow).map(row => ({
      summary: Array.from(row.get('div').element.children, cell => cell.textContent?.trim()).join(
        ' ',
      ),
      versions: row.findAll('[role="combobox"]').map(select => select.attributes('aria-label')),
    }))
  return { wrapper, rows }
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.unstubAllGlobals()
  useCommandPalette().contextCommands.value = []
})

it('shows one project row for several pins and keeps it when a pin changes', async () => {
  const calls = stubPypi(['requests', 'httpx'], {
    status: () => ({ status: 'active' }),
    weekly: () => 1_200_000,
  })
  const { wrapper, rows } = await mountCompare('requests@2.32.0,httpx@0.28.1,Requests@2.32.5')
  const expected = [
    {
      summary: 'requests active 1.2M / week',
      versions: ['Version for requests, column 1', 'Version for Requests, column 3'],
    },
    { summary: 'httpx active 1.2M / week', versions: ['Version for httpx, column 2'] },
  ]
  await vi.waitFor(() => expect(rows()).toEqual(expected))
  const requested = ['stats httpx', 'stats requests', 'status httpx', 'status requests']
  expect(calls.toSorted()).toEqual(requested)
  expect(wrapper.get('a[href="https://pypistats.org/"]').text()).toBe('PyPI Stats')

  await refreshNuxtData()
  expect(calls.toSorted()).toEqual(requested)

  await wrapper.vm.$router.replace(
    '/compare?packages=requests@2.31.0,httpx@0.28.1,Requests@2.32.5&facets=engines',
  )
  await vi.waitFor(() => expect(wrapper.text()).toContain('@2.31.0'))
  expect(rows()).toEqual(expected)
  expect(calls.toSorted()).toEqual(requested)
  wrapper.unmount()
})

it('shows the archive reason and zero downloads without marking other projects active', async () => {
  const calls = stubPypi(['old', 'down', 'unmarked'], {
    status: name => {
      if (name === 'old') return { status: 'archived', reason: 'Use new instead' }
      return name === 'down' ? fail() : {}
    },
    weekly: name => (name === 'old' ? 0 : fail()),
  })
  const { wrapper, rows } = await mountCompare('old@1.0,down@1.0,unmarked@1.0')
  await vi.waitFor(() =>
    expect(rows().map(row => row.summary)).toEqual([
      'old archived 0 / week',
      'down Status unknown Downloads unknown',
      'unmarked Status unknown Downloads unknown',
    ]),
  )
  expect(wrapper.getComponent(ProjectRow).text()).toContain('Use new instead')
  await refreshNuxtData()
  expect(calls).toHaveLength(6)
  wrapper.unmount()
})

it('renders the release comparison while project data is still loading', async () => {
  const never = new Promise(() => {})
  stubPypi(['requests'], { status: () => never, weekly: () => never })
  const { wrapper, rows } = await mountCompare('requests@2.32.0,requests@2.32.5')
  await vi.waitFor(() =>
    expect(wrapper.getComponent(FacetRow).text()).toContain('Python >=3.9Python >=3.9'),
  )
  expect(rows().map(row => row.summary)).toEqual(['requests … …'])
  wrapper.unmount()
})
