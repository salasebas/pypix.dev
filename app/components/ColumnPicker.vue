<script setup lang="ts">
import type { ColumnConfig, ColumnId } from '#shared/types/preferences'

const props = defineProps<{
  columns: ColumnConfig[]
}>()

const emit = defineEmits<{
  toggle: [columnId: ColumnId]
  reset: []
}>()

// Columns that can be toggled (name is always visible)
const toggleableColumns = computed(() => props.columns.filter(col => col.id !== 'name'))

// Map column IDs to i18n keys
const columnLabels = computed(() => ({
  name: $t('filters.columns.name'),
  version: $t('filters.columns.version'),
  description: $t('filters.columns.description'),
  downloads: $t('filters.columns.downloads'),
  updated: $t('filters.columns.published'),
  maintainers: $t('filters.columns.maintainers'),
  keywords: $t('filters.columns.keywords'),
  security: $t('filters.columns.security'),
  selection: $t('filters.columns.selection'),
}))

function getColumnLabel(id: ColumnId): string {
  const key = columnLabels.value[id]
  return key ?? id
}
</script>

<template>
  <MenuBase v-if="toggleableColumns.length" align="end" :label="$t('filters.columns.show')">
    <template #trigger="{ props: trigger }">
      <ButtonBase v-bind="trigger" classicon="i-lucide:columns-3-cog">
        <span class="max-sm:sr-only">{{ $t('filters.columns.title') }}</span>
      </ButtonBase>
    </template>
    <div class="popup-label font-mono" aria-hidden="true">{{ $t('filters.columns.show') }}</div>
    <MenuCheckboxItem
      v-for="column in toggleableColumns"
      :key="column.id"
      :value="column.id"
      :checked="column.visible"
      :disabled="column.disabled"
      @update:checked="emit('toggle', column.id)"
    >
      {{ getColumnLabel(column.id) }}
      <span v-if="column.disabled" class="ms-auto text-2xs text-fg-subtle">
        {{ $t('filters.columns.coming_soon') }}
      </span>
    </MenuCheckboxItem>
    <div role="separator" class="popup-separator" />
    <MenuItem icon="i-lucide:rotate-ccw" @select="emit('reset')">
      {{ $t('filters.columns.reset') }}
    </MenuItem>
  </MenuBase>
</template>
