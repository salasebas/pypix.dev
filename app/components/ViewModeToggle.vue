<script setup lang="ts">
import type { ViewMode } from '#shared/types/preferences'

const viewMode = defineModel<ViewMode>({ default: 'cards' })

const options = computed(() => [
  {
    value: 'cards' as const,
    label: $t('filters.view_mode.cards'),
    icon: 'i-lucide:rows-2' as const,
  },
  {
    value: 'table' as const,
    label: $t('filters.view_mode.table'),
    icon: 'i-lucide:table' as const,
  },
])
</script>

<template>
  <SegmentedControl v-model="viewMode" :label="$t('filters.view_mode.label')" :options icon-only />
</template>
