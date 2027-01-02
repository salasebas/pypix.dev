<script setup lang="ts">
import type { ColumnConfig } from '#shared/types/preferences'

const props = defineProps<{
  results: NpmSearchResult[]
  columns: ColumnConfig[]
  selecting?: boolean
}>()

const isVisible = (id: ColumnConfig['id']) =>
  props.columns.some(column => column.id === id && column.visible)
const showVersion = computed(() => isVisible('version'))
const isNarrow = useMediaQuery('(max-width: 639.9px)')
const showDescription = computed(() => !isNarrow.value && isVisible('description'))
</script>

<template>
  <table class="w-full table-fixed">
    <thead class="border-b border-border">
      <tr class="text-xs text-start text-fg-muted font-mono uppercase tracking-wider">
        <th
          scope="col"
          class="py-3 px-3 text-start font-medium"
          :class="{ 'sm:w-64': showDescription }"
        >
          {{ $t('filters.columns.name') }}
        </th>
        <th v-if="showVersion" scope="col" class="py-3 px-3 text-start font-medium w-28">
          {{ $t('filters.columns.version') }}
        </th>
        <th v-if="showDescription" scope="col" class="py-3 px-3 text-start font-medium">
          {{ $t('filters.columns.description') }}
        </th>
        <th scope="col" class="w-12">
          <span class="sr-only">{{
            selecting ? $t('package.links.compare') : $t('package.get_started.copy_command')
          }}</span>
        </th>
      </tr>
    </thead>
    <tbody>
      <SearchResultsTableRow
        v-for="(result, index) in results"
        :key="result.package.name"
        :name="result.package.name"
        :index="index"
        :selecting="selecting"
        :show-version="showVersion"
        :show-description="showDescription"
      />
    </tbody>
  </table>
</template>
