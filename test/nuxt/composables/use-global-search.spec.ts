import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { buildGlobalSearchQuery } from '~/composables/useGlobalSearch'

describe('useGlobalSearch', () => {
  beforeEach(() => {
    localStorage.clear()
    clearNuxtData()
    useState<string>('search-query').value = ''
    useState<string>('committed-search-query').value = ''
    const { settings } = useSettings()
    settings.value.instantSearch = true
    vi.useRealTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('drops the npm provider marker, and the page when the query changes', async () => {
    expect(buildGlobalSearchQuery({ p: 'npm', q: 'django', page: '2' }, 'requests')).toEqual({
      p: undefined,
      q: 'requests',
      page: undefined,
    })
    expect(buildGlobalSearchQuery({ p: 'npm', q: 'django', page: '2' }, 'django')).toEqual({
      p: undefined,
      q: 'django',
      page: '2',
    })
  })

  it('normalizes whitespace for the submitted PyPI package query', async () => {
    expect(buildGlobalSearchQuery({}, 'better ')).toEqual({
      q: 'better',
      p: undefined,
    })
    expect(buildGlobalSearchQuery({}, 'better auth')).toEqual({
      q: 'better-auth',
      p: undefined,
    })
    expect(buildGlobalSearchQuery({}, 'better  auth')).toEqual({
      q: 'better-auth',
      p: undefined,
    })
  })

  it('does not navigate from the homepage after an instant-search query is cleared', async () => {
    await navigateTo('/')

    let search: ReturnType<typeof useGlobalSearch> | null = null

    await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch()
          return () => h('div')
        },
      }),
      { route: '/' },
    )

    vi.useFakeTimers()
    search!.model.value = 'requests'
    await nextTick()

    expect(useRoute().name).toBe('index')

    search!.model.value = ''
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)

    expect(useRoute().name).toBe('index')
    expect(useRoute().query.q).toBeUndefined()
  })

  it('navigates when instant search settles outside the search page', async () => {
    await navigateTo('/package/django')

    let search: ReturnType<typeof useGlobalSearch> | null = null

    await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch('header')
          return () => h('div')
        },
      }),
      { route: '/package/django' },
    )

    const router = useRouter()
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined)

    search!.model.value = 'requests'
    await nextTick()

    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith({
        name: 'search',
        query: {
          q: 'requests',
          p: undefined,
        },
      }),
    )
  })

  it('debounces the committed query while instant search is typing', async () => {
    await navigateTo('/')

    let search: ReturnType<typeof useGlobalSearch> | null = null

    await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch()
          return () => h('div')
        },
      }),
      { route: '/' },
    )

    vi.useFakeTimers()
    search!.model.value = 'requests'
    await nextTick()

    expect(search!.committedModel.value).toBe('')

    await vi.advanceTimersByTimeAsync(349)
    expect(search!.committedModel.value).toBe('')
    await vi.advanceTimersByTimeAsync(1)

    expect(search!.committedModel.value).toBe('requests')
  })

  it('preserves replacement text when clearing the previous query and typing immediately', async () => {
    let search: ReturnType<typeof useGlobalSearch> | undefined
    await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch('header')
          return () => h('div')
        },
      }),
      { route: '/search?q=requests' },
    )
    search!.model.value = ''
    search!.model.value = 'django'
    await vi.waitFor(() => expect(useRoute().query.q).toBe('django'))
    expect(search!.model.value).toBe('django')
  })

  it('waits for explicit submission of a two-character project name', async () => {
    let search: ReturnType<typeof useGlobalSearch> | undefined
    await mountSuspended(
      defineComponent({
        setup() {
          search = useGlobalSearch()
          return () => h('div')
        },
      }),
      { route: '/' },
    )
    vi.useFakeTimers()
    search!.model.value = 'uv'
    await vi.advanceTimersByTimeAsync(400)
    expect(search!.committedModel.value).toBe('')
    search!.startSearch()
    expect(search!.committedModel.value).toBe('uv')
  })
})
