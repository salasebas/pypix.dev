<script setup lang="ts">
const props = defineProps<{
  name: string
  index?: number
  selecting?: boolean
  searchQuery?: string
}>()

const { isPackageSelected } = usePackageSelection()
const card = useTemplateRef('card')
const { summary, status } = usePypiSummary(() => props.name, card)
const isExactMatch = computed(
  () => props.searchQuery?.trim().toLowerCase() === props.name.toLowerCase(),
)
</script>

<template>
  <BaseCard
    ref="card"
    class="sm:p-4! flex items-center gap-4"
    :selected="selecting && isPackageSelected(name)"
    :is-exact-match="isExactMatch"
  >
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-2 h-6">
        <h2 class="min-w-0 truncate font-mono text-base font-medium">
          <SearchResultsName :name="name" :index="index" :selecting="selecting" />
        </h2>
        <span
          v-if="isExactMatch"
          class="shrink-0 text-xs px-1.5 py-0.5 rounded bg-bg-elevated border border-border-hover text-fg"
          >{{ $t('search.exact_match') }}</span
        >
        <SkeletonInline v-if="status === 'pending'" class="h-3 w-12 shrink-0" />
        <span
          v-else-if="summary"
          class="shrink-0 max-w-24 truncate font-mono text-xs text-fg-subtle"
          dir="ltr"
          >{{ summary.version }}</span
        >
      </div>
      <div class="mt-1 h-5 flex items-center">
        <SkeletonBlock v-if="status === 'pending'" class="h-3.5 w-3/5" />
        <p v-else class="truncate text-sm text-fg-muted" dir="auto">
          {{ status === 'error' ? $t('search.summary_unavailable') : summary?.description }}
        </p>
      </div>
    </div>
    <SearchResultsAction
      :name="name"
      :version="summary?.version"
      :selecting="selecting"
      show-command
    />
  </BaseCard>
</template>
