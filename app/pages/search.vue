<script setup lang="ts">
import type { ColumnConfig, FilterChip, SortKey } from '#shared/types/preferences'
import { onKeyDown } from '@vueuse/core'
import { debounce } from 'perfect-debounce'
import { normalizeSearchParam } from '#shared/utils/url'

definePageMeta({
  preserveScrollOnQuery: true,
})

const route = useRoute()

const { selectedPackages, showSelectionView, openSelectionView, closeSelectionView } =
  usePackageSelection()

watch(selectedPackages, packages => {
  if (packages.length === 0) {
    closeSelectionView()
  }
})

// Preferences (persisted to localStorage)
const {
  viewMode,
  paginationMode,
  pageSize: preferredPageSize,
  columns,
  toggleColumn,
  resetColumns,
} = usePackageListPreferences()

const PYPI_SEARCH_COLUMN_IDS = new Set(['name'])

// Debounced URL update for page (less aggressive to avoid too many URL changes)
//Use History API directly to update URL without triggering Router's scroll-to-top
const updateUrlPage = debounce((page: number) => {
  const url = new URL(window.location.href)
  if (page > 1) {
    url.searchParams.set('page', page.toString())
  } else {
    url.searchParams.delete('page')
  }
  // This updates the address bar "silently"
  window.history.replaceState(window.history.state, '', url)
}, 500)

const { model: searchQuery, committedModel: committedQuery } = useGlobalSearch()
const query = computed(() => searchQuery.value)

// Track if page just loaded (for hiding "Searching..." during view transition)
const hasInteracted = shallowRef(false)
onMounted(() => {
  // Small delay to let view transition complete
  setTimeout(() => {
    hasInteracted.value = true
  }, 300)
})

const paginated = computed(() => viewMode.value === 'table' || paginationMode.value === 'paginated')
const initialPage = computed(() => {
  const page = Number(normalizeSearchParam(route.query.page))
  if (!Number.isSafeInteger(page) || page < 1) return 1
  return paginated.value ? page : Math.min(100, page)
})
const currentPage = shallowRef(1)
onMounted(() => {
  currentPage.value = initialPage.value
})
const offset = computed(() =>
  paginated.value ? (currentPage.value - 1) * preferredPageSize.value : 0,
)
const requestedSize = computed(
  () => preferredPageSize.value * (paginated.value ? 1 : currentPage.value),
)
const disabledSortKeys: SortKey[] = [
  'downloads-week',
  'downloads-day',
  'downloads-month',
  'downloads-year',
  'updated',
]

const displayResults = computed<NpmSearchResult[]>(() => visibleResults.value.objects)
const {
  filters,
  sortOption,
  availableKeywords,
  activeFilters,
  setTextFilter,
  setSearchScope,
  setDownloadRange,
  setSecurity,
  setUpdatedWithin,
  toggleKeyword,
  clearFilter,
  clearAllFilters,
} = useStructuredFilters({
  packages: displayResults,
  initialSort: 'relevance-desc', // Default to search relevance
  searchQueryModel: searchQuery,
})

const {
  data: visibleResults,
  status,
  retry,
  isLoadingMore,
  hasMore,
} = useSearch(committedQuery, requestedSize, sortOption, offset)
const isRelevanceSort = computed(
  () => sortOption.value === 'relevance-desc' || sortOption.value === 'relevance-asc',
)

const displayColumns = computed<ColumnConfig[]>(() => {
  return columns.value
    .filter(column => PYPI_SEARCH_COLUMN_IDS.has(column.id))
    .map(column => ({
      id: column.id,
      width: column.width,
      visible: true,
      sortable: false,
    }))
})

const effectiveTotal = computed(() => visibleResults.value.total)

// Handle filter chip removal
function handleClearFilter(chip: FilterChip) {
  clearFilter(chip)
}

// Should we show the loading spinner?
const showSearching = computed(() => {
  // Don't show during initial page load (view transition)
  if (!hasInteracted.value) return false
  // Show if pending and no results yet
  return status.value === 'pending' && displayResults.value.length === 0
})

// Load more when triggered by infinite scroll
function loadMore() {
  if (paginated.value || isLoadingMore.value || !hasMore.value) return
  // Increase requested size to trigger fetch
  currentPage.value++
}
onBeforeUnmount(() => {
  updateUrlPage.cancel()
})

// Update URL when page changes from scrolling
function handlePageChange(page: number) {
  if (!paginated.value) updateUrlPage(page)
}

watch(currentPage, page => {
  if (paginated.value) updateUrlPage(page)
})
watch(paginated, enabled => {
  if (enabled) return
  currentPage.value = 1
  updateUrlPage(1)
})
watch(status, value => {
  if (value === 'success' && paginated.value && offset.value >= effectiveTotal.value) {
    currentPage.value = Math.max(1, Math.ceil(effectiveTotal.value / preferredPageSize.value))
  }
})

watch(
  sortOption,
  () => {
    currentPage.value = 1
  },
  { flush: 'sync' },
)

// Reset page when query changes
watch(query, (newQuery, oldQuery) => {
  if (newQuery.trim() === (oldQuery || '').trim() || (!oldQuery && newQuery === route.query.q))
    return
  currentPage.value = 1
  hasInteracted.value = true
})

const isVisible = (el: HTMLElement) => el.getClientRects().length > 0

function getFocusableElements(): HTMLElement[] {
  const packages = Array.from(document.querySelectorAll<HTMLElement>('[data-result-index]'))
    .filter(isVisible)
    .sort((a, b) => {
      const aIdx = Number.parseInt(a.dataset.resultIndex ?? '0', 10)
      const bIdx = Number.parseInt(b.dataset.resultIndex ?? '0', 10)
      return aIdx - bIdx
    })

  return packages
}

/**
 * Focus an element and scroll it into view
 */
function focusElement(el: HTMLElement) {
  el.focus()
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

// Navigate to package page
async function navigateToPackage(packageName: string) {
  await navigateTo(packageRoute(packageName))
}

// Track the input value when user pressed Enter (for navigating when results arrive)
const pendingEnterQuery = shallowRef<string | null>(null)

// Watch for results to navigate when Enter was pressed before results arrived
watch(displayResults, newResults => {
  if (!pendingEnterQuery.value) return

  // Check if input is still focused (user hasn't started navigating or clicked elsewhere)
  if (document.activeElement?.tagName !== 'INPUT') {
    pendingEnterQuery.value = null
    return
  }

  // Navigate if first result matches the query that was entered
  const firstResult = newResults[0]
  if (firstResult?.package.name === pendingEnterQuery.value) {
    pendingEnterQuery.value = null
    navigateToPackage(firstResult.package.name)
  }
})

/**
 * Focus the header search input
 */
function focusSearchInput() {
  const searchInput = document.querySelector<HTMLInputElement>(
    'input[type="search"], input[name="q"]',
  )
  searchInput?.focus()
}

const keyboardShortcuts = useKeyboardShortcuts()

function handleResultsKeydown(e: KeyboardEvent) {
  if (!keyboardShortcuts.value) {
    return
  }
  // If the active element is an input, navigate to exact match or wait for results
  if (e.key === 'Enter' && document.activeElement?.tagName === 'INPUT') {
    // Get value directly from input; route updates can lag behind the active keystroke
    const inputValue = (document.activeElement as HTMLInputElement).value.trim()
    if (!inputValue) return

    // When instantSearch is off, commit the query so search starts
    if (status.value === 'error' && committedQuery.value === inputValue) retry()
    committedQuery.value = inputValue

    // Check if first result matches the input value exactly
    const firstResult = displayResults.value[0]
    if (firstResult?.package.name === inputValue) {
      pendingEnterQuery.value = null
      return navigateToPackage(firstResult.package.name)
    }

    // No match yet - store input value, watcher will handle navigation when results arrive
    pendingEnterQuery.value = inputValue
    return
  }

  const elements = getFocusableElements()
  if (elements.length === 0) return

  const currentIndex = elements.findIndex(el => el === document.activeElement)

  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const nextIndex = currentIndex < 0 ? 0 : Math.min(currentIndex + 1, elements.length - 1)
    const el = elements[nextIndex]
    if (el) focusElement(el)
    return
  }

  if (e.key === 'ArrowUp') {
    e.preventDefault()
    // At first result or no result focused: return focus to search input
    if (currentIndex <= 0) {
      focusSearchInput()
      return
    }
    const nextIndex = currentIndex - 1
    const el = elements[nextIndex]
    if (el) focusElement(el)
    return
  }

  if (e.key === 'Enter') {
    // Browser handles Enter on focused links naturally, but handle for non-link elements
    if (document.activeElement && elements.includes(document.activeElement as HTMLElement)) {
      const el = document.activeElement as HTMLElement
      // Only prevent default and click if it's not already a link (links handle Enter natively)
      if (el.tagName !== 'A') {
        e.preventDefault()
        el.click()
      }
    }
  }
}

onKeyDown(['ArrowDown', 'ArrowUp', 'Enter'], handleResultsKeydown)

useSeoMeta({
  title: () =>
    `${query.value ? $t('search.title_search', { search: query.value }) : $t('search.title_packages')} - pypix`,
  ogTitle: () =>
    `${query.value ? $t('search.title_search', { search: query.value }) : $t('search.title_packages')} - pypix`,
  twitterTitle: () =>
    `${query.value ? $t('search.title_search', { search: query.value }) : $t('search.title_packages')} - pypix`,
  description: () =>
    query.value
      ? $t('search.meta_description', { search: query.value })
      : $t('search.meta_description_packages'),
  ogDescription: () =>
    query.value
      ? $t('search.meta_description', { search: query.value })
      : $t('search.meta_description_packages'),
  twitterDescription: () =>
    query.value
      ? $t('search.meta_description', { search: query.value })
      : $t('search.meta_description_packages'),
})

defineOgImage(
  'Page.takumi',
  {
    title: () =>
      `${query.value ? $t('search.title_search', { search: query.value }) : $t('search.title_packages')} - pypix`,
    description: () =>
      query.value
        ? $t('search.meta_description', { search: query.value })
        : $t('search.meta_description_packages'),
  },
  {
    alt: () =>
      query.value
        ? `Search results for "${query.value}" on pypix`
        : 'Search PyPI packages on pypix',
  },
)

// -----------------------------------
// Live region debouncing logic
// -----------------------------------
const isMobile = useIsMobile()

// Evaluate the text that should be announced to screen readers
const rawLiveRegionMessage = computed(() => {
  if (status.value === 'error') {
    return $t('search.catalog_error')
  }

  // If status is pending, no update phrase needed yet
  if (status.value === 'pending') {
    return ''
  }

  if (visibleResults.value && displayResults.value.length > 0) {
    if (viewMode.value === 'table' || paginationMode.value === 'paginated') {
      const pSize = displayResults.value.length

      return $t(
        'filters.count.showing_paginated',
        {
          pageSize: pSize.toString(),
          count: $n(effectiveTotal.value),
        },
        effectiveTotal.value,
      )
    }

    if (isRelevanceSort.value) {
      return $t(
        'search.found_packages',
        { count: $n(visibleResults.value.total) },
        visibleResults.value.total,
      )
    }

    return $t(
      'search.found_packages_sorted',
      { count: $n(effectiveTotal.value) },
      effectiveTotal.value,
    )
  }

  if (status.value === 'success') {
    if (displayResults.value.length === 0 && query.value) {
      return $t('search.no_results', { query: query.value })
    }
  }

  return ''
})

const debouncedLiveRegionMessage = ref('')

const updateLiveRegionMobile = debounce((val: string) => {
  debouncedLiveRegionMessage.value = val
}, 700)

const updateLiveRegionDesktop = debounce((val: string) => {
  debouncedLiveRegionMessage.value = val
}, 250)

watch(
  rawLiveRegionMessage,
  newVal => {
    if (!newVal) {
      updateLiveRegionMobile.cancel()
      updateLiveRegionDesktop.cancel()
      debouncedLiveRegionMessage.value = ''
      return
    }

    if (isMobile.value) {
      updateLiveRegionDesktop.cancel()
      updateLiveRegionMobile(newVal)
    } else {
      updateLiveRegionMobile.cancel()
      updateLiveRegionDesktop(newVal)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  updateLiveRegionMobile.cancel()
  updateLiveRegionDesktop.cancel()
})
</script>

<template>
  <PackageActionBar v-if="!showSelectionView" />

  <main class="flex-1 py-8 search-page" :class="{ 'overflow-x-hidden': viewMode !== 'table' }">
    <div class="container-sm">
      <div class="flex items-center justify-between gap-4 mb-4">
        <h1 class="font-mono text-2xl sm:text-3xl font-medium">
          {{ $t('search.title') }}
        </h1>
        <button
          v-if="showSelectionView"
          type="button"
          class="cursor-pointer inline-flex items-center gap-2 font-mono text-sm text-fg-muted hover:text-fg transition-colors duration-200 rounded focus-visible:outline-accent/70 shrink-0"
          @click="closeSelectionView"
          :aria-label="$t('nav.back')"
        >
          <span class="i-lucide:arrow-left rtl-flip w-4 h-4" aria-hidden="true" />
          <span class="hidden sm:inline">{{ $t('nav.back') }}</span>
        </button>
      </div>

      <PackageSelectionView
        v-if="showSelectionView && selectedPackages.length"
        :view-mode="viewMode"
      />

      <section v-else-if="committedQuery" class="results-layout">
        <SearchResultsSkeleton
          v-if="showSearching"
          :view-mode="viewMode"
          :pagination-mode="paginationMode"
        />

        <div v-else>
          <div v-if="status === 'error'" class="py-12 text-center">
            <p class="text-fg-muted font-mono mb-6 text-center">
              {{ $t('search.catalog_error') }}
            </p>
            <ButtonBase @click="retry">{{ $t('common.retry') }}</ButtonBase>
          </div>

          <div v-else-if="visibleResults && displayResults.length > 0" class="mb-6">
            <PackageListToolbar
              :filters="filters"
              v-model:sort-option="sortOption"
              v-model:view-mode="viewMode"
              :columns="displayColumns"
              v-model:pagination-mode="paginationMode"
              v-model:page-size="preferredPageSize"
              :total-count="effectiveTotal"
              :filtered-count="displayResults.length"
              :available-keywords="availableKeywords"
              :active-filters="activeFilters"
              :disabled-sort-keys="disabledSortKeys"
              search-context
              @toggle-column="toggleColumn"
              @toggle-selection="openSelectionView"
              @reset-columns="resetColumns"
              @clear-filter="handleClearFilter"
              @clear-all-filters="clearAllFilters"
              @update:text="setTextFilter"
              @update:search-scope="setSearchScope"
              @update:download-range="setDownloadRange"
              @update:security="setSecurity"
              @update:updated-within="setUpdatedWithin"
              @toggle-keyword="toggleKeyword"
            />
            <p
              v-if="viewMode === 'cards' && paginationMode === 'infinite'"
              class="text-fg-muted text-sm mt-4 font-mono"
            >
              <template v-if="isRelevanceSort">
                {{
                  $t(
                    'search.found_packages',
                    { count: $n(visibleResults.total) },
                    visibleResults.total,
                  )
                }}
              </template>
              <template v-else>
                {{
                  $t('search.found_packages_sorted', { count: $n(effectiveTotal) }, effectiveTotal)
                }}
              </template>
              <span aria-hidden="true" v-if="status === 'pending'" class="text-fg-subtle">
                {{ $t('search.updating') }}
              </span>
            </p>
            <p
              v-if="viewMode === 'table' || paginationMode === 'paginated'"
              class="text-fg-muted text-sm mt-4 font-mono"
            >
              {{
                $t(
                  'filters.count.showing_paginated',
                  {
                    pageSize: $n(displayResults.length),
                    count: $n(effectiveTotal),
                  },
                  effectiveTotal,
                )
              }}
            </p>
          </div>

          <div v-else-if="status === 'success'" class="py-12">
            <p class="text-fg-muted font-mono mb-6 text-center">
              {{ $t('search.no_results', { query }) }}
            </p>
          </div>

          <PackageList
            v-show="displayResults.length > 0"
            :results="displayResults"
            :search-query="query"
            :filters="filters"
            search-context
            heading-level="h2"
            show-publisher
            :has-more="hasMore"
            :is-loading="isLoadingMore"
            :page-size="preferredPageSize"
            :initial-page="paginated ? 1 : initialPage"
            :view-mode="viewMode"
            :columns="displayColumns"
            v-model:sort-option="sortOption"
            :pagination-mode="paginationMode"
            :current-page="paginated ? 1 : currentPage"
            @load-more="loadMore"
            @page-change="handlePageChange"
            @click-keyword="toggleKeyword"
          />

          <PaginationControls
            v-if="displayResults.length > 0"
            v-model:mode="paginationMode"
            v-model:page-size="preferredPageSize"
            v-model:current-page="currentPage"
            :total-items="effectiveTotal"
            :view-mode="viewMode"
          />
        </div>
      </section>

      <section v-else class="py-20 text-center">
        <p class="text-fg-subtle font-mono text-sm">{{ $t('search.start_typing') }}</p>
      </section>
    </div>

    <div role="status" class="sr-only">
      {{ debouncedLiveRegionMessage }}
    </div>
  </main>
</template>

<style scoped>
.results-layout {
  min-height: 50vh;
  overflow-anchor: none;
}
</style>
