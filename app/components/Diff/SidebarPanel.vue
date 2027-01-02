<script setup lang="ts">
import { packageRoute } from '~/utils/router'
import type { IconClass } from '~/types/icon'

const props = defineProps<{
  compare: CompareResponse
  groupedDeps: Map<string, CompareResponse['dependencyChanges']>
  allChanges: FileChange[]
  showSettings?: boolean
}>()

const emit = defineEmits<{
  'file-select': [file: FileChange]
}>()

const selectedFile = defineModel<FileChange | null>('selectedFile', { default: null })
const fileFilter = defineModel<'all' | 'added' | 'removed' | 'modified'>('fileFilter', {
  default: 'all',
})

const sectionOrder = ['dependencies', 'optionalDependencies']
const { t } = useI18n()
const sectionMeta = computed<Record<string, { label: string; icon: IconClass }>>(() => ({
  dependencies: { label: t('compare.dependencies'), icon: 'i-lucide:box' },
  optionalDependencies: { label: t('compare.optional_dependencies'), icon: 'i-lucide:circle-help' },
}))

const sectionList = computed(() => {
  const entries = Array.from(props.groupedDeps.entries())
  return entries
    .map(([key, changes]) => ({
      key,
      changes,
      label: sectionMeta.value[key]?.label ?? key,
      icon: sectionMeta.value[key]?.icon ?? 'i-lucide:box',
      order: sectionOrder.indexOf(key) === -1 ? sectionOrder.length + 1 : sectionOrder.indexOf(key),
    }))
    .sort((a, b) => a.order - b.order)
})

const filesOpen = shallowRef(true)
const fileSearch = ref('')

const filteredChanges = computed(() => {
  let files = props.allChanges
  if (fileFilter.value !== 'all') {
    files = files.filter(f => f.type === fileFilter.value)
  }
  if (fileSearch.value.trim()) {
    const query = fileSearch.value.trim().toLowerCase()
    files = files.filter(f => f.path.toLowerCase().includes(query))
  }
  return files
})

function getSemverBadgeClass(semverDiff: string | null | undefined): string {
  switch (semverDiff) {
    case 'major':
      return 'bg-red-500/10 text-red-800 dark:text-red-300'
    case 'minor':
      return 'bg-yellow-500/10 text-yellow-800 dark:text-yellow-300'
    case 'patch':
      return 'bg-green-500/10 text-green-800 dark:text-green-300'
    case 'prerelease':
      return 'bg-purple-500/10 text-purple-800 dark:text-purple-300'
    default:
      return 'bg-bg-muted text-fg-subtle'
  }
}

function handleFileSelect(file: FileChange) {
  selectedFile.value = file
  emit('file-select', file)
}
</script>

<template>
  <div class="flex flex-col min-h-0">
    <!-- Summary section -->
    <div class="border-b border-border shrink-0">
      <div class="px-3 py-2.5 border-b border-border">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-medium flex items-center gap-1.5">
            <span class="i-lucide-lightbulb w-3.5 h-3.5" />
            {{ $t('compare.summary') }}
          </span>
          <div class="flex items-center gap-3 font-mono text-3xs">
            <span class="flex items-center gap-1">
              <span class="text-diff-added">+{{ compare.stats.filesAdded }}</span>
              <span class="text-fg-subtle">/</span>
              <span class="text-diff-removed">-{{ compare.stats.filesRemoved }}</span>
              <span class="text-fg-subtle">/</span>
              <span class="text-diff-modified">~{{ compare.stats.filesModified }}</span>
            </span>
            <span v-if="compare.dependencyChanges.length > 0" class="text-fg-muted">
              {{
                $t(
                  'compare.deps_count',
                  { count: compare.dependencyChanges.length },
                  compare.dependencyChanges.length,
                )
              }}
            </span>
          </div>
        </div>
      </div>

      <div
        v-if="compare.meta.warnings?.length"
        class="px-3 py-2 bg-yellow-500/5 border-b border-border"
      >
        <div class="flex items-start gap-2">
          <span
            class="i-lucide:triangle-alert w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
          />
          <div class="text-3xs text-fg-muted">
            <p v-for="warning in compare.meta.warnings" :key="warning">{{ warning }}</p>
          </div>
        </div>
      </div>

      <div v-if="compare.dependencyChanges.length > 0" class="px-3 py-2.5 space-y-2">
        <Disclosure v-for="section in sectionList" :key="section.key" size="sm">
          <template #title>
            <span :class="section.icon" class="w-3.5 h-3.5" aria-hidden="true" />
            {{ section.label }} ({{ section.changes.length }})
          </template>

          <div class="space-y-1 ms-5 max-h-40 overflow-y-auto">
            <div
              v-for="dep in section.changes"
              :key="dep.name"
              class="flex flex-wrap items-center gap-2 text-xs py-0.5"
            >
              <span
                :class="[
                  'w-3 h-3 shrink-0',
                  dep.type === 'added'
                    ? 'i-lucide:plus text-diff-added'
                    : dep.type === 'removed'
                      ? 'i-lucide:minus text-diff-removed'
                      : 'i-lucide:arrow-left-right text-diff-modified',
                ]"
              />

              <NuxtLink
                :to="packageRoute(dep.name)"
                class="font-mono hover:text-fg transition-colors truncate min-w-0"
              >
                {{ dep.name }}
              </NuxtLink>

              <div
                class="flex flex-wrap items-center justify-end gap-1.5 text-fg-muted font-mono text-3xs ms-auto min-w-0 wrap-anywhere"
              >
                <span
                  v-if="dep.from"
                  :class="{ 'line-through text-fg-subtle': dep.type === 'updated' }"
                >
                  {{ dep.from }}
                </span>
                <span v-if="dep.type === 'updated'" class="i-lucide:arrow-right w-2.5 h-2.5" />
                <span v-if="dep.to">{{ dep.to }}</span>
              </div>

              <span
                v-if="dep.semverDiff"
                class="text-4xs px-1.5 py-0.5 rounded font-medium shrink-0"
                :class="getSemverBadgeClass(dep.semverDiff)"
              >
                {{ dep.semverDiff }}
              </span>
            </div>
          </div>
        </Disclosure>
      </div>

      <div
        v-if="compare.dependencyChanges.length === 0 && !compare.meta.warnings?.length"
        class="px-3 py-2 text-3xs text-fg-muted text-center"
      >
        {{ $t('compare.no_dependency_changes') }}
      </div>
    </div>

    <!-- File browser -->
    <div class="flex-1 min-h-0 overflow-y-auto">
      <button
        type="button"
        :aria-expanded="filesOpen"
        @click="filesOpen = !filesOpen"
        class="w-full text-start border-b border-border px-3 py-2 shrink-0 cursor-pointer flex items-center justify-between gap-2"
      >
        <span class="text-xs font-medium flex items-center gap-1.5">
          <span class="i-lucide:file-text w-3.5 h-3.5" />
          {{ $t('compare.file_changes') }}
        </span>
        <span
          class="i-lucide:chevron-right w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-250"
          :class="{ 'rotate-90': filesOpen }"
          aria-hidden="true"
        />
      </button>
      <CollapsiblePanel :open="filesOpen">
        <div class="sticky top-0 z-1 bg-bg-subtle border-b border-border px-3 py-2 space-y-2">
          <div class="relative">
            <span
              class="absolute inset-is-2 top-1/2 -translate-y-1/2 i-lucide:search w-3 h-3 text-fg-subtle pointer-events-none"
            />
            <input
              v-model="fileSearch"
              type="search"
              :placeholder="$t('compare.search_files_placeholder')"
              :aria-label="$t('compare.search_files_placeholder')"
              class="w-full text-2xs ps-6.5 pe-2 py-1 bg-bg-subtle border border-border rounded font-mono placeholder:text-fg-subtle transition-colors hover:border-border-hover focus:border-accent focus:outline-none"
            />
          </div>
          <div class="flex items-center justify-end">
            <select
              v-model="fileFilter"
              :aria-label="$t('compare.filter_files_label')"
              class="text-3xs px-2 py-1 bg-bg-subtle border border-border rounded font-mono cursor-pointer hover:border-border-hover transition-colors"
            >
              <option value="all">
                {{ $t('compare.file_filter_option.all', { count: allChanges.length }) }}
              </option>
              <option value="added">
                {{ $t('compare.file_filter_option.added', { count: compare.stats.filesAdded }) }}
              </option>
              <option value="removed">
                {{
                  $t('compare.file_filter_option.removed', { count: compare.stats.filesRemoved })
                }}
              </option>
              <option value="modified">
                {{
                  $t('compare.file_filter_option.modified', { count: compare.stats.filesModified })
                }}
              </option>
            </select>
          </div>
        </div>

        <div>
          <div v-if="filteredChanges.length === 0" class="p-8 text-center text-xs text-fg-muted">
            {{
              fileSearch.trim()
                ? $t('compare.no_files_search', { query: fileSearch.trim() })
                : fileFilter === 'all'
                  ? $t('compare.no_files_all')
                  : fileFilter === 'added'
                    ? $t('compare.no_files_filtered', { filter: $t('compare.filter.added') })
                    : fileFilter === 'removed'
                      ? $t('compare.no_files_filtered', { filter: $t('compare.filter.removed') })
                      : $t('compare.no_files_filtered', { filter: $t('compare.filter.modified') })
            }}
          </div>

          <DiffFileTree
            v-else
            :files="filteredChanges"
            :selected-path="selectedFile?.path ?? null"
            @select="handleFileSelect"
          />
        </div>
      </CollapsiblePanel>
    </div>
  </div>
</template>
