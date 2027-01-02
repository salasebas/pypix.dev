import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import SearchPage from '~/pages/search.vue'

describe('search page', () => {
  const offscreen = new Set<number>()
  class VisibilityObserver {
    constructor(private report: IntersectionObserverCallback) {}
    observe(target: Element) {
      const row = target.querySelector<HTMLElement>('[data-result-index]')
      const isIntersecting = !offscreen.has(Number(row?.dataset.resultIndex))
      this.report(
        [{ target, isIntersecting } as unknown as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      )
    }
    unobserve() {}
    disconnect() {}
  }

  const summaries: string[] = []
  const requests: { q: string; size: number; offset?: number }[] = []

  beforeEach(() => {
    requests.length = 0
    summaries.length = 0
    offscreen.clear()
    vi.stubGlobal('IntersectionObserver', VisibilityObserver)
    localStorage.clear()
    useState<string>('search-query').value = ''
    useState<string>('committed-search-query').value = ''
    useSettings().settings.value.instantSearch = true
    vi.stubGlobal(
      '$fetch',
      async (url: string, options?: { query: { q: string; size: number; offset?: number } }) => {
        if (url.startsWith('/api/pypi/summary/')) {
          summaries.push(url.split('/').at(-1)!)
          return { version: '1.2.3', description: `About ${url.split('/').at(-1)}` }
        }
        if (url !== '/api/pypi/names') throw new Error(`Unexpected request: ${url}`)
        const { q, size, offset } = options!.query
        requests.push({ q, size, offset })
        if (q === 'nothing') return { names: [], total: 0 }
        return {
          names: Array.from({ length: size }, (_, i) => `${q}-${(offset ?? 0) + i}`),
          total: 6000,
        }
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('requests one page of the new query when typing after several pages have loaded', async () => {
    let search!: ReturnType<typeof useGlobalSearch>
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch('header')
          return () => h(SearchPage)
        },
      }),
      { route: '/search?q=fast&page=3' },
    )
    await vi.waitFor(() => expect(wrapper.text()).toContain('6,000'))
    expect(requests.at(-1)).toMatchObject({ q: 'fast', size: 75 })
    requests.length = 0

    search.model.value = 'fastapi'

    await vi.waitFor(() => expect(requests.some(({ q }) => q === 'fastapi')).toBe(true))
    expect(requests).toEqual([{ q: 'fastapi', size: 25, offset: undefined }])
    wrapper.unmount()
  })

  it.each([
    ['cards', 'About fast-0'],
    ['table', '1.2.3'],
  ])('compares the packages picked in the %s view', async (viewMode, details) => {
    localStorage.setItem(
      'npmx-list-prefs',
      JSON.stringify({ viewMode, paginationMode: 'paginated' }),
    )
    const wrapper = await mountSuspended(SearchPage, {
      route: '/search?q=fast',
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.text()).toContain(details))
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)

    await wrapper
      .findAll('button')
      .find(button => button.text() === 'compare')!
      .trigger('click')
    const boxes = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')
    boxes[0]!.element.click()
    boxes[1]!.element.focus()
    boxes[1]!.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await vi.waitFor(() =>
      expect(decodeURIComponent(wrapper.find('a[href*="/compare"]').attributes('href')!)).toBe(
        '/compare?packages=fast-0,fast-1',
      ),
    )
    expect(useRoute().query.q).toBe('fast')

    boxes[1]!.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false))
    await vi.waitFor(() => expect(useRoute().query.selection).toBeFalsy())
    wrapper.unmount()
  })

  it('skips packages that cannot be picked when moving with the arrow keys', async () => {
    localStorage.setItem('npmx-list-prefs', JSON.stringify({ viewMode: 'table' }))
    const others = Array.from({ length: 8 }, (_, i) => `other-${i}`)
    const selection = ['fast-1', 'fast-4', ...others].join(',')
    const wrapper = await mountSuspended(SearchPage, {
      route: `/search?q=fast&selection=${selection}`,
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('input[type="checkbox"]').exists()).toBe(true))

    const focused = () => (document.activeElement as HTMLElement).dataset.resultIndex
    const press = () =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      )
    press()
    expect(focused()).toBe('1')
    press()
    expect(focused()).toBe('4')
    wrapper.unmount()
  })

  it('keeps the comparison through an open column menu and a search without results', async () => {
    localStorage.setItem('npmx-list-prefs', JSON.stringify({ viewMode: 'table' }))
    let search!: ReturnType<typeof useGlobalSearch>
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch('header')
          return () => h(SearchPage)
        },
      }),
      { route: '/search?q=fast&selection=fast-0,fast-1', attachTo: document.body },
    )
    await vi.waitFor(() => expect(wrapper.text()).toContain('2 selected'))
    const menu = wrapper.find('button[aria-haspopup="menu"]')
    await menu.trigger('click')
    expect(menu.attributes('aria-expanded')).toBe('true')
    await vi.waitFor(() => expect(document.activeElement?.closest('[role="menu"]')).toBeTruthy())
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await vi.waitFor(() => expect(menu.attributes('aria-expanded')).toBe('false'))
    expect(wrapper.text()).toContain('2 selected')

    search.model.value = 'nothing'
    await vi.waitFor(() => expect(wrapper.text()).toContain('No packages found'))
    expect(wrapper.text()).toContain('2 selected')
    expect(wrapper.find('a[href*="/compare"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('loads details only for the rows on screen', async () => {
    localStorage.setItem('npmx-list-prefs', JSON.stringify({ viewMode: 'table' }))
    for (let index = 2; index < 25; index++) offscreen.add(index)
    const wrapper = await mountSuspended(SearchPage, { route: '/search?q=lazy' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('1.2.3'))
    expect(wrapper.findAll('tbody tr')).toHaveLength(25)
    expect(summaries).toEqual(['lazy-0', 'lazy-1'])
    wrapper.unmount()
  })

  it('copies an exact version only once the version is known', async () => {
    localStorage.setItem('npmx-list-prefs', JSON.stringify({ viewMode: 'table' }))
    const { settings } = useSettings()
    settings.value.pythonVersionStyle = 'exact'
    offscreen.add(1)
    const wrapper = await mountSuspended(SearchPage, { route: '/search?q=pinned' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('1.2.3'))
    const [known, unknown] = wrapper.findAll('tbody button')
    expect(known!.attributes('aria-label')).toContain('pinned-0==1.2.3')
    expect(known!.attributes('disabled')).toBeUndefined()
    expect(unknown!.attributes('disabled')).toBeDefined()
    settings.value.pythonVersionStyle = 'unpinned'
    wrapper.unmount()
  })
})
