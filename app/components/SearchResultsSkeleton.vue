<script setup lang="ts">
import type { PaginationMode, ViewMode } from '#shared/types/preferences'

const props = withDefaults(
  defineProps<{
    viewMode?: ViewMode
    paginationMode?: PaginationMode
  }>(),
  {
    viewMode: 'table',
    paginationMode: 'paginated',
  },
)

const showTable = computed(() => props.viewMode === 'table')
const showPagination = computed(
  () => props.viewMode === 'table' || props.paginationMode === 'paginated',
)

const rowWidths = ['w-34', 'w-42', 'w-30', 'w-48', 'w-38', 'w-44', 'w-32', 'w-46', 'w-36', 'w-40']
</script>

<template>
  <div class="mb-6" aria-hidden="true">
    <div data-testid="search-skeleton-toolbar" class="mb-2">
      <div class="h-10 mb-2 flex items-center justify-between sm:justify-end gap-3">
        <SkeletonBlock class="h-10 w-36 rounded-md" />
        <SkeletonBlock class="h-10 w-20 rounded-md" />
      </div>
      <div class="h-14 flex items-center justify-between gap-3">
        <SkeletonBlock class="h-4 w-44 rounded" />
        <SkeletonBlock class="h-9 w-28 rounded-md" />
      </div>
    </div>

    <div v-if="showTable">
      <div class="h-10 border-b border-border px-3 flex items-center">
        <SkeletonBlock class="h-3 w-16 rounded" />
      </div>
      <div
        v-for="(width, index) in rowWidths"
        :key="index"
        data-testid="search-skeleton-row"
        class="h-12 border-b border-border px-3 flex items-center justify-between gap-4"
      >
        <SkeletonBlock class="h-4 rounded" :class="width" />
        <SkeletonBlock class="h-4 w-4 rounded-sm" />
      </div>
    </div>

    <ol v-else class="list-none m-0 p-0">
      <li
        v-for="(width, index) in rowWidths.slice(0, 8)"
        :key="index"
        data-testid="search-skeleton-row"
        class="pb-4"
      >
        <div
          class="rounded-lg border border-border bg-bg-subtle p-4 flex items-center justify-between gap-4"
        >
          <div class="flex-1 min-w-0">
            <div class="h-6 flex items-center">
              <SkeletonBlock class="h-4 rounded" :class="width" />
            </div>
            <div class="mt-1 h-5 flex items-center">
              <SkeletonBlock class="h-3.5 w-3/5 rounded" />
            </div>
          </div>
          <SkeletonBlock class="h-9 w-9 sm:w-36 rounded-md" />
        </div>
      </li>
    </ol>

    <div
      v-if="showPagination"
      data-testid="search-skeleton-pagination"
      class="flex flex-wrap items-center justify-between gap-4 py-4 mt-2"
    >
      <SkeletonBlock class="h-10 w-36 rounded-md" />
      <div class="flex items-center gap-3">
        <SkeletonBlock class="h-5 w-24 rounded" />
        <SkeletonBlock class="h-8 w-8 rounded" />
        <SkeletonBlock class="h-8 w-8 rounded" />
        <SkeletonBlock class="h-8 w-8 rounded" />
      </div>
    </div>
  </div>
</template>
