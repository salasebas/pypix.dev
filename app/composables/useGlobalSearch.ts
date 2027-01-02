import type { LocationQueryRaw } from 'vue-router'
import { normalizeSearchParam } from '#shared/utils/url'
import { debounce } from 'perfect-debounce'

const pagesWithLocalFilter = new Set(['~username', 'org'])

function normalizeSubmittedSearchQuery(value: string) {
  return value.trim().replace(/\s+/g, '-')
}

export function buildGlobalSearchQuery(
  routeQuery: LocationQueryRaw,
  value: string,
): LocationQueryRaw {
  const q = normalizeSubmittedSearchQuery(value) || undefined
  return { ...routeQuery, q, p: undefined, page: q === routeQuery.q ? routeQuery.page : undefined }
}

export function useGlobalSearch(place: 'header' | 'content' = 'content') {
  const { settings } = useSettings()
  const router = useRouter()
  const route = useRoute()
  const queryFromRoute = () => (route.name === 'search' ? normalizeSearchParam(route.query.q) : '')
  const searchQuery = useState<string>('search-query', queryFromRoute)
  const committed = useState<string>('committed-search-query', queryFromRoute)

  function submit() {
    const q = normalizeSubmittedSearchQuery(searchQuery.value)
    if (pagesWithLocalFilter.has(String(route.name)) && place === 'content') return
    committed.value = q
    if (route.name === 'search') {
      if (q !== queryFromRoute() || route.query.p) {
        router.replace({ query: buildGlobalSearchQuery(route.query, q) })
      }
    } else if (q) {
      router.push({ name: 'search', query: buildGlobalSearchQuery({}, q) })
    }
  }

  const delayedSubmit = debounce(submit, 350)
  onScopeDispose(() => delayedSubmit.cancel())

  onMounted(() => {
    const initial = queryFromRoute()
    if (initial && !searchQuery.value) {
      searchQuery.value = initial
      committed.value = initial
    }
  })

  watch(queryFromRoute, q => {
    delayedSubmit.cancel()
    searchQuery.value = q
    committed.value = q
  })

  const model = computed({
    get: () => searchQuery.value,
    set(value: string) {
      searchQuery.value = value
      delayedSubmit.cancel()
      if (!settings.value.instantSearch) return
      if (value.trim().length < 3) {
        committed.value = ''
        if (route.name === 'search' && !value.trim()) delayedSubmit()
        return
      }
      delayedSubmit()
    },
  })

  function startSearch() {
    delayedSubmit.cancel()
    submit()
  }

  return { model, committedModel: committed, startSearch }
}
