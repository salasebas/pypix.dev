<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'
import { WindowVirtualizer } from 'virtua/vue'

/** Number of items to render statically during SSR */
const SSR_COUNT = 20

const props = defineProps<{
  /** List of search results to display */
  results: NpmSearchResult[]
  /** Filters to apply to the results */
  filters?: StructuredFilters
  /** Heading level for package names */
  headingLevel?: 'h2' | 'h3'
  /** Whether to show publisher username on cards */
  showPublisher?: boolean
  /** Whether there are more items to load */
  hasMore?: boolean
  /** Whether currently loading more items */
  isLoading?: boolean
  /** Page size for tracking current page */
  pageSize?: PageSize
  /** Initial page to scroll to (1-indexed) */
  initialPage?: number
  /** Search query for highlighting exact matches */
  searchQuery?: string
  /** View mode: cards or table */
  viewMode?: ViewMode
  /** Column configuration for table view */
  columns?: ColumnConfig[]
  /** Pagination mode: infinite or paginated */
  paginationMode?: PaginationMode
  /** Current page (1-indexed) for paginated mode */
  currentPage?: number
  /** When true, shows search-specific UI (relevance sort, no filters) */
  searchContext?: boolean
  /** Search results are picked for comparison instead of opened */
  selecting?: boolean
}>()

const emit = defineEmits<{
  /** Emitted when scrolled near the bottom and more items should be loaded */
  'loadMore': []
  /** Emitted when the visible page changes */
  'pageChange': [page: number]
  /** Emitted when sort option changes (table view) */
  'update:sortOption': [option: SortOption]
  /** Emitted when a keyword is clicked */
  'clickKeyword': [keyword: string]
}>()

// Reference to WindowVirtualizer for infinite scroll detection
const listRef = useTemplateRef<WindowVirtualizerHandle>('listRef')

/** Sort option for table header sorting */
const sortOption = defineModel<SortOption>('sortOption')

// View mode and columns
const viewMode = computed(() => props.viewMode ?? 'cards')
const columns = computed(() => {
  const targetColumns = props.columns ?? DEFAULT_COLUMNS
  if (props.searchContext) return targetColumns.map(column => ({ ...column, sortable: false }))
  return targetColumns
})
// Table view forces pagination mode (no virtualization for tables)
const paginationMode = computed(() =>
  viewMode.value === 'table' ? 'paginated' : (props.paginationMode ?? 'infinite'),
)
const currentPage = computed(() => props.currentPage ?? 1)
const pageSize = computed(() => props.pageSize ?? 25)
// Numeric page size for virtual scroll and arithmetic (use 25 as default)
const numericPageSize = computed(() => pageSize.value)
const isShortList = computed(
  () =>
    !props.hasMore &&
    props.results.length > 0 &&
    props.results.length <= Math.min(SSR_COUNT, numericPageSize.value),
)
const totalPages = computed(() =>
  Math.max(1, Math.ceil(props.results.length / numericPageSize.value)),
)
const effectiveCurrentPage = computed(() => Math.min(currentPage.value, totalPages.value))
const isLoadingUnfetchedPage = computed(
  () =>
    paginationMode.value === 'paginated' && isLoading.value && currentPage.value > totalPages.value,
)

// Compute paginated results for paginated mode
const displayedResults = computed(() => {
  if (paginationMode.value === 'infinite') {
    return props.results
  }

  if (isLoadingUnfetchedPage.value) {
    return []
  }

  const start = (effectiveCurrentPage.value - 1) * numericPageSize.value
  const end = start + numericPageSize.value
  return props.results.slice(start, end)
})

const cardSkeletonWidths = ['w-34', 'w-42', 'w-30', 'w-48', 'w-38', 'w-44']

watch(
  [paginationMode, currentPage, totalPages],
  ([mode, page, pages]) => {
    if (mode === 'paginated' && page > pages) {
      emit('pageChange', pages)
    }
  },
  { immediate: true },
)

// Set up infinite scroll if hasMore is provided
const hasMore = computed(() => props.hasMore ?? false)
const isLoading = computed(() => props.isLoading ?? false)
const itemCount = computed(() => props.results.length)

const { handleScroll, scrollToPage } = useVirtualInfiniteScroll({
  listRef,
  itemCount,
  hasMore,
  isLoading,
  pageSize: numericPageSize,
  threshold: 5,
  onLoadMore: () => emit('loadMore'),
  onPageChange: page => emit('pageChange', page),
})

// Scroll to initial page once list is ready and has items
const hasScrolledToInitial = shallowRef(false)

watch(
  [() => props.results.length, () => props.initialPage, listRef],
  ([length, initialPage, list]) => {
    if (!hasScrolledToInitial.value && list && length > 0 && initialPage && initialPage > 1) {
      // Wait for next tick to ensure list is rendered
      nextTick(() => {
        scrollToPage(initialPage)
        hasScrolledToInitial.value = true
      })
    }
  },
  { immediate: true },
)

const ENTRANCE_MS = 150
const MAX_ENTRANCE_DELAY_MS = 100

const firstEnteringIndex = shallowRef(Infinity)
const { start: endEntranceLater, stop: cancelEntranceEnd } = useTimeoutFn(
  () => {
    firstEnteringIndex.value = Infinity
  },
  ENTRANCE_MS + MAX_ENTRANCE_DELAY_MS,
  { immediate: false },
)

function entranceAttrs(index: number) {
  const position = index - firstEnteringIndex.value
  if (position < 0) return { class: undefined, style: undefined }
  return {
    class: 'motion-safe:animate-fade-in motion-safe:animate-fill-both',
    style: {
      animationDelay: `${Math.min(position * 20, MAX_ENTRANCE_DELAY_MS)}ms`,
      animationDuration: `${ENTRANCE_MS}ms`,
    },
  }
}

watch(
  () => props.results,
  (newResults, oldResults) => {
    const isSameList =
      newResults.length > 0 && newResults[0]?.package.name === oldResults[0]?.package.name
    if (!isSameList) {
      hasScrolledToInitial.value = false
      cancelEntranceEnd()
      firstEnteringIndex.value = Infinity
    } else if (newResults.length > oldResults.length) {
      firstEnteringIndex.value = oldResults.length
      endEntranceLater()
    }
  },
)

function scrollToIndex(index: number, smooth = true) {
  listRef.value?.scrollToIndex(index, { align: 'center', smooth })
}

defineExpose({
  scrollToIndex,
})
</script>

<template>
  <div>
    <!-- Table View -->
    <template v-if="viewMode === 'table'">
      <SearchResultsTable
        v-if="searchContext"
        :results="displayedResults"
        :columns="columns"
        :selecting="selecting"
      />
      <PackageTable
        v-else
        :results="displayedResults"
        :filters="filters"
        :columns="columns"
        v-model:sort-option="sortOption"
        :is-loading="isLoading"
        @click-keyword="emit('clickKeyword', $event)"
      />
    </template>

    <!-- Card View with Infinite Scroll -->
    <template v-else-if="paginationMode === 'infinite' && !isShortList">
      <!-- SSR: Render static list for first page, replaced by virtual list on client -->
      <ClientOnly>
        <WindowVirtualizer
          ref="listRef"
          :data="results"
          :item-size="searchContext ? 98 : 140"
          as="ol"
          item="li"
          class="list-none m-0 p-0"
          @scroll="handleScroll"
        >
          <template #default="{ item, index }">
            <div class="pb-4">
              <SearchResultsCard
                v-if="searchContext"
                :key="item.package.name"
                :name="item.package.name"
                :index="index"
                :selecting="selecting"
                :search-query="searchQuery"
                v-bind="entranceAttrs(index)"
              />
              <PackageCard
                v-else
                :key="item.package.name"
                :result="item"
                :heading-level="headingLevel"
                :show-publisher="showPublisher"
                :index="index"
                :search-query="searchQuery"
                v-bind="entranceAttrs(index)"
                :filters="filters"
                @click-keyword="emit('clickKeyword', $event)"
              />
            </div>
          </template>
        </WindowVirtualizer>

        <!-- SSR fallback: static list of first page results -->
        <template #fallback>
          <ol class="list-none m-0 p-0">
            <li v-for="(item, index) in results.slice(0, SSR_COUNT)" :key="item.package.name">
              <div class="pb-4">
                <SearchResultsCard
                  v-if="searchContext"
                  :name="item.package.name"
                  :index="index"
                  :selecting="selecting"
                  :search-query="searchQuery"
                />
                <PackageCard
                  v-else
                  :result="item"
                  :heading-level="headingLevel"
                  :show-publisher="showPublisher"
                  :index="index"
                  :search-query="searchQuery"
                  :filters="filters"
                  @click-keyword="emit('clickKeyword', $event)"
                />
              </div>
            </li>
          </ol>
        </template>
      </ClientOnly>
    </template>

    <!-- Card View with Pagination -->
    <template v-else>
      <!-- Loading state when fetching page data -->
      <ol v-if="isLoading && displayedResults.length === 0" class="list-none m-0 p-0">
        <li
          v-for="(width, index) in cardSkeletonWidths"
          :key="`page-skeleton-${index}`"
          data-testid="package-page-skeleton-row"
          class="pb-4"
        >
          <div class="rounded-lg border border-border bg-bg-subtle p-4" aria-hidden="true">
            <div class="flex items-start justify-between gap-4 mb-4">
              <SkeletonBlock class="h-5 rounded" :class="width" />
              <SkeletonBlock class="h-5 w-5 rounded-sm" />
            </div>
            <SkeletonBlock class="h-4 w-full max-w-xl rounded mb-3" />
            <SkeletonBlock class="h-4 w-3/5 rounded" />
          </div>
        </li>
      </ol>
      <ol v-else class="list-none m-0 p-0">
        <li v-for="(item, index) in displayedResults" :key="item.package.name" class="pb-4">
          <SearchResultsCard
            v-if="searchContext"
            :name="item.package.name"
            :index="index"
            :selecting="selecting"
            :search-query="searchQuery"
            v-bind="entranceAttrs(index)"
          />
          <PackageCard
            v-else
            :result="item"
            :heading-level="headingLevel"
            :show-publisher="showPublisher"
            :index="index"
            :search-query="searchQuery"
            v-bind="entranceAttrs(index)"
            :filters="filters"
            @click-keyword="emit('clickKeyword', $event)"
          />
        </li>
      </ol>
    </template>

    <!-- Initial loading state (card view only - table has its own skeleton) -->
    <div
      v-if="isLoading && results.length === 0 && viewMode !== 'table'"
      class="py-12 flex items-center justify-center"
    >
      <div class="flex items-center gap-3 text-fg-muted font-mono text-sm">
        <span
          class="w-5 h-5 border-2 border-fg-subtle border-t-fg rounded-full motion-safe:animate-spin"
        />
        {{ $t('common.loading') }}
      </div>
    </div>

    <!-- Loading more indicator (infinite scroll mode only) -->
    <div
      v-else-if="isLoading && paginationMode === 'infinite'"
      class="py-4 flex items-center justify-center"
    >
      <div class="flex items-center gap-3 text-fg-muted font-mono text-sm">
        <span
          class="w-4 h-4 border-2 border-fg-subtle border-t-fg rounded-full motion-safe:animate-spin"
        />
        {{ $t('common.loading_more') }}
      </div>
    </div>

    <!-- End of results (infinite scroll mode only) -->
    <p
      v-else-if="!hasMore && results.length > 0 && paginationMode === 'infinite'"
      class="py-4 text-center text-fg-subtle font-mono text-sm"
    >
      {{ $t('common.end_of_results') }}
    </p>

    <!-- Empty state (card view only - table has its own) -->
    <p
      v-if="results.length === 0 && !isLoading && viewMode !== 'table'"
      class="py-12 text-center text-fg-subtle font-mono text-sm"
    >
      {{ $t('filters.table.no_packages') }}
    </p>
  </div>
</template>
