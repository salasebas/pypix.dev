import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SortOption } from '#shared/types/preferences'
import { defineComponent, h, nextTick, ref } from 'vue'

const pending = new Map<string, (names: string[] | null) => void>()

const request = vi.fn(
  (url: string, { query }: { query: { q: string } }) =>
    new Promise((resolve, reject) => {
      if (url !== '/api/pypi/names') throw new Error(`Unexpected request: ${url}`)
      pending.set(query.q, names => {
        if (names) resolve({ names, total: names.length })
        else reject(new Error('unavailable'))
      })
    }),
)

describe('useSearch', () => {
  beforeEach(() => {
    vi.stubGlobal('$fetch', request.mockClear())
    pending.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('can retry the same query after a failed catalog request', async () => {
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          const { data, status, retry } = useSearch('requests')
          return () =>
            h('button', { onClick: retry }, data.value.objects[0]?.package.name ?? status.value)
        },
      }),
    )
    pending.get('requests')!(null)
    await flushPromises()
    expect(wrapper.text()).toBe('error')
    await wrapper.trigger('click')
    pending.get('requests')!(['requests'])
    await flushPromises()
    expect(wrapper.text()).toBe('requests')
  })

  it('clears stale results and ignores late replies without fetching package metadata', async () => {
    const query = ref('requests')
    const offset = ref(0)
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          const { data } = useSearch(query, 1, 'relevance-desc', offset)
          return () => h('div', data.value.objects.map(result => result.package.name).join(','))
        },
      }),
    )
    pending.get('requests')!(['requests'])
    await flushPromises()
    expect(wrapper.text()).toBe('requests')

    query.value = 'dja'
    await nextTick()
    expect(wrapper.text()).toBe('')
    query.value = 'django'
    await nextTick()
    pending.get('django')!(['django'])
    await flushPromises()
    pending.get('dja')!(['djangorestframework'])
    await flushPromises()
    expect(wrapper.text()).toBe('django')
    offset.value = 1
    await nextTick()
    expect(wrapper.text()).toBe('')
    pending.get('django')!(['django-rest'])
    await flushPromises()
    expect(wrapper.text()).toBe('django-rest')
    expect(request).toHaveBeenCalledTimes(4)
  })

  it('appends only missing names when more are requested, and starts over on a new order', async () => {
    const size = ref(2)
    const sort = ref<SortOption>('relevance-desc')
    const all = ['a', 'b', 'c', 'd']
    const ranges: [number, number][] = []
    vi.stubGlobal(
      '$fetch',
      async (_: string, { query }: { query: { size: number; offset?: number; sort?: string } }) => {
        const offset = query.offset ?? 0
        ranges.push([offset, query.size])
        const names = query.sort === 'name-desc' ? all.toReversed() : all
        return { names: names.slice(offset, offset + query.size), total: all.length }
      },
    )
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          const { data } = useSearch('letters', size, sort)
          return () => h('div', data.value.objects.map(result => result.package.name).join(','))
        },
      }),
    )
    await flushPromises()
    size.value = 3
    await flushPromises()
    expect(wrapper.text()).toBe('a,b,c')
    sort.value = 'name-desc'
    await flushPromises()
    expect(wrapper.text()).toBe('d,c,b')
    size.value = 4
    await flushPromises()
    expect(wrapper.text()).toBe('d,c,b,a')
    expect(ranges).toEqual([
      [0, 2],
      [2, 1],
      [0, 3],
      [3, 1],
    ])
  })
})
