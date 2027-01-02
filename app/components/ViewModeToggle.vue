<script setup lang="ts">
import type { ViewMode } from '#shared/types/preferences'

const viewMode = defineModel<ViewMode>({ default: 'cards' })
</script>

<template>
  <div
    class="isolate flex rounded-md border border-border p-0.5 bg-bg-muted"
    role="group"
    :aria-label="$t('filters.view_mode.label')"
  >
    <button
      type="button"
      class="relative flex items-center px-2.5 py-2 text-sm font-medium rounded-sm border border-transparent transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-fg focus-visible:ring-offset-1"
      :class="viewMode === 'cards' ? 'text-fg' : 'text-fg-muted hover:text-fg'"
      :aria-pressed="viewMode === 'cards'"
      :aria-label="$t('filters.view_mode.cards')"
      @click="viewMode = 'cards'"
    >
      <SelectionIndicator
        v-if="viewMode === 'cards'"
        class="-m-px border border-solid border-fg-subtle bg-bg-subtle"
      />
      <span class="block i-lucide:rows-2 w-4 h-4" aria-hidden="true" />
      <span class="sr-only">{{ $t('filters.view_mode.cards') }}</span>
    </button>
    <button
      type="button"
      class="relative flex items-center px-2.5 py-2 text-sm font-medium rounded-sm border border-transparent transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-fg focus-visible:ring-offset-1"
      :class="viewMode === 'table' ? 'text-fg' : 'text-fg-muted hover:text-fg'"
      :aria-pressed="viewMode === 'table'"
      :aria-label="$t('filters.view_mode.table')"
      @click="viewMode = 'table'"
    >
      <SelectionIndicator
        v-if="viewMode === 'table'"
        class="-m-px border border-solid border-fg-subtle bg-bg-subtle"
      />
      <span class="block i-lucide:table w-4 h-4" aria-hidden="true" />
      <span class="sr-only">{{ $t('filters.view_mode.table') }}</span>
    </button>
  </div>
</template>
