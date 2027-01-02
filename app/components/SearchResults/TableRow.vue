<script setup lang="ts">
const props = defineProps<{
  name: string
  index?: number
  selecting?: boolean
  showVersion?: boolean
  showDescription?: boolean
}>()

const { isPackageSelected } = usePackageSelection()
const { settings } = useSettings()
const row = useTemplateRef('row')
const { summary, status } = usePypiSummary(
  () => props.name,
  row,
  () =>
    !!(props.showVersion || props.showDescription) || settings.value.pythonVersionStyle === 'exact',
)
</script>

<template>
  <tr
    ref="row"
    class="relative scale-100 [clip-path:inset(0)] h-12 border-b border-border transition-colors duration-150 has-[:focus-visible]:(outline-2 outline-accent -outline-offset-2)"
    :class="selecting && isPackageSelected(name) ? 'bg-accent/10' : 'hover:bg-bg-muted'"
  >
    <td class="ps-3 pe-3 font-mono text-sm truncate">
      <SearchResultsName :name="name" :index="index" :selecting="selecting" />
    </td>
    <td v-if="showVersion" class="px-3 font-mono text-xs text-fg-subtle truncate">
      <SkeletonInline v-if="status === 'pending'" class="h-3 w-12 align-middle" />
      <span v-else-if="status === 'error'" :title="$t('search.summary_unavailable')">
        <span aria-hidden="true">-</span>
        <span class="sr-only">{{ $t('search.summary_unavailable') }}</span>
      </span>
      <span v-else dir="ltr">{{ summary?.version ?? '-' }}</span>
    </td>
    <td v-if="showDescription" class="px-3 text-sm text-fg-muted truncate" dir="auto">
      <SkeletonInline v-if="status === 'pending'" class="h-3.5 w-3/5 align-middle" />
      <template v-else>{{
        status === 'error' ? $t('search.summary_unavailable') : summary?.description || '-'
      }}</template>
    </td>
    <td class="pe-1.5">
      <SearchResultsAction
        class="flex! ms-auto"
        :name="name"
        :version="summary?.version"
        :selecting="selecting"
      />
    </td>
  </tr>
</template>
