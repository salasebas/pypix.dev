import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import type { SearchRequest } from '~/workers/pypi-index'

const pending = new Map<string, (names: string[] | null) => void>()

class SearchWorker extends EventTarget {
  postMessage({ query, id }: SearchRequest) {
    pending.set(query, names => {
      this.dispatchEvent(
        new MessageEvent('message', {
          data: { id, result: names && { names, total: names.length } },
        }),
      )
    })
  }
}

describe('useSearch', () => {
  beforeEach(() => {
    vi.stubGlobal('Worker', SearchWorker)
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
    const fetch = vi.fn()
    vi.stubGlobal('$fetch', fetch)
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
    expect(fetch).not.toHaveBeenCalled()
  })
})
