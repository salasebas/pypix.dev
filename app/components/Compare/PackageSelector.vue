<script setup lang="ts">
import type { SlimVersion } from '#shared/types/npm-registry'
import { isPypiPrerelease, normalizePypiName } from '#shared/utils/pypi'
import { normalizePypiSearchTerm } from '#shared/pypi/name-search'
import { refDebounced } from '@vueuse/core'
import {
  NO_DEPENDENCY_ID,
  comparisonRelease,
  isComparisonSpec,
} from '~/composables/useComparisonSelection'

const packages = defineModel<string[]>({ required: true })

const props = defineProps<{
  /** Maximum number of packages allowed */
  max?: number
  histories?: ReadonlyMap<string, Pick<SlimVersion, 'version' | 'deprecated'>[]>
}>()

const maxPackages = computed(() => props.max ?? MAX_PACKAGE_SELECTION)

// Input state
const inputValue = shallowRef('')
const isInputFocused = shallowRef(false)

// Keyboard navigation state
const highlightedIndex = shallowRef(-1)
const listRef = useTemplateRef('listRef')
const PAGE_JUMP = 5

const pinned = computed(() => {
  const spec = inputValue.value.trim()
  return spec.includes('@') && isComparisonSpec(spec) ? spec : ''
})

const { t } = useI18n()

function releaseOptions(name: string, selectedVersion?: string) {
  const history = props.histories?.get(name)
  const versions = history ? [...history] : []
  const missing = selectedVersion && !versions.some(item => item.version === selectedVersion)
  if (missing) versions.unshift({ version: selectedVersion })
  return versions.map(({ version, deprecated }) => {
    const spec = name + '@' + version
    const label = [
      version,
      isPypiPrerelease(version) && t('compare.selector.prerelease'),
      deprecated && t('pypi_distributions.yanked'),
      history && missing && version === selectedVersion && t('compare.selector.unavailable'),
    ]
      .filter(Boolean)
      .join(' · ')
    return { version, label, spec }
  })
}

const selected = computed(() =>
  packages.value.flatMap((spec, index) => {
    if (spec === NO_DEPENDENCY_ID) return []
    const { name, version } = comparisonRelease(spec)
    return [{ spec, index, name, version, options: releaseOptions(name, version) }]
  }),
)
const projects = computed(() => Map.groupBy(selected.value, ({ name }) => normalizePypiName(name)))

function changeVersion(index: number, name: string, version?: string) {
  const spec = version ? name + '@' + version : name
  if (!packages.value.includes(spec)) packages.value = packages.value.with(index, spec)
}

const repeatProject = computed(() => {
  const term = normalizePypiSearchTerm(inputValue.value.replace(/@$/, ''))
  return selected.value.find(
    item => normalizePypiSearchTerm(item.name) === term && item.options.length,
  )
})

const debouncedInput = refDebounced(inputValue, 350)
const {
  data: searchData,
  status,
  retry,
} = useSearch(
  () =>
    !pinned.value && !repeatProject.value && debouncedInput.value === inputValue.value
      ? inputValue.value
      : '',
  15,
)

const isSearching = computed(() => status.value === 'pending')

// Trigger strings for "What Would James Do?" typeahead Easter egg
// Intentionally not localized
const EASTER_EGG_TRIGGERS = new Set([
  'no dep',
  'none',
  'vanilla',
  'diy',
  'zero',
  'nothing',
  '0',
  "don't",
  'native',
  'use the platform',
])

// Check if "no dependency" option should show in typeahead
const showNoDependencyOption = computed(() => {
  if (packages.value.includes(NO_DEPENDENCY_ID)) return false
  const input = inputValue.value.toLowerCase().trim()
  if (!input) return false
  return EASTER_EGG_TRIGGERS.has(input)
})

// Filter out already selected packages
const filteredResults = computed(() => {
  if (pinned.value) {
    return packages.value.includes(pinned.value)
      ? []
      : [{ name: pinned.value, description: undefined }]
  }
  if (repeatProject.value) {
    return repeatProject.value.options
      .filter(option => !packages.value.includes(option.spec))
      .map(option => ({
        name: option.spec,
        description: option.label === option.version ? undefined : option.label,
      }))
  }
  if (debouncedInput.value !== inputValue.value || !searchData.value?.objects) return []
  return searchData.value.objects
    .map(o => ({
      name: o.package.name,
      description: o.package.description,
    }))
    .filter(r => !packages.value.includes(r.name))
})

// Unified list of navigable items for keyboard navigation
const navigableItems = computed(() => {
  const items: { type: 'no-dependency' | 'package'; name: string }[] = []
  if (showNoDependencyOption.value) {
    items.push({ type: 'no-dependency', name: NO_DEPENDENCY_ID })
  }
  for (const r of filteredResults.value) {
    items.push({ type: 'package', name: r.name })
  }
  return items
})

const showResults = computed(
  () => isInputFocused.value && (navigableItems.value.length > 0 || isSearching.value),
)
const resultIndexOffset = computed(() => (showNoDependencyOption.value ? 1 : 0))

const numberFormatter = useNumberFormatter()

function addPackage(name: string) {
  if (packages.value.length >= maxPackages.value) return
  if (packages.value.includes(name)) return

  // Keep NO_DEPENDENCY_ID always last
  if (name === NO_DEPENDENCY_ID) {
    packages.value = [...packages.value, name]
  } else if (packages.value.includes(NO_DEPENDENCY_ID)) {
    // Insert before the no-dep entry
    const withoutNoDep = packages.value.filter(p => p !== NO_DEPENDENCY_ID)
    packages.value = [...withoutNoDep, name, NO_DEPENDENCY_ID]
  } else {
    packages.value = [...packages.value, name]
  }
  inputValue.value = ''
  highlightedIndex.value = -1
}

const selectedRef = useTemplateRef('selectedRef')

function removeButtons() {
  return [...(selectedRef.value?.querySelectorAll<HTMLElement>('[data-remove]') ?? [])]
}

async function removePackage(index: number, event: MouseEvent) {
  const before = removeButtons()
  const position = before.indexOf(event.currentTarget as HTMLElement)
  const neighbor = (before[position + 1] ?? before[position - 1])?.dataset.remove
  packages.value = packages.value.toSpliced(index, 1)
  await nextTick()
  const next = removeButtons().find(button => button.dataset.remove === neighbor)
  const target = next ?? containerRef.value?.querySelector('input')
  target?.focus()
}

const pendingEnter = shallowRef(false)
watchEffect(() => {
  if (!pendingEnter.value || status.value !== 'success') return
  pendingEnter.value = false
  const term = normalizePypiSearchTerm(inputValue.value)
  const match = filteredResults.value.find(result => normalizePypiSearchTerm(result.name) === term)
  if (match) addPackage(match.name)
})

function handleKeydown(e: KeyboardEvent) {
  if (e.isComposing) return

  const items = navigableItems.value
  const count = items.length

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      if (count === 0) return
      if (highlightedIndex.value < count - 1) {
        highlightedIndex.value++
      } else {
        highlightedIndex.value = 0
      }
      break

    case 'ArrowUp':
      e.preventDefault()
      if (count === 0) return
      if (highlightedIndex.value > 0) {
        highlightedIndex.value--
      } else {
        highlightedIndex.value = count - 1
      }
      break

    case 'PageDown':
      e.preventDefault()
      if (count === 0) return
      if (highlightedIndex.value === -1) {
        highlightedIndex.value = Math.min(PAGE_JUMP - 1, count - 1)
      } else {
        highlightedIndex.value = Math.min(highlightedIndex.value + PAGE_JUMP, count - 1)
      }
      break

    case 'PageUp':
      e.preventDefault()
      if (count === 0) return
      highlightedIndex.value = Math.max(highlightedIndex.value - PAGE_JUMP, 0)
      break

    case 'Enter': {
      const inputValueTrim = inputValue.value.trim()
      if (!inputValueTrim) return

      e.preventDefault()

      // If an item is highlighted, select it
      if (highlightedIndex.value >= 0 && highlightedIndex.value < count) {
        addPackage(items[highlightedIndex.value]!.name)
        return
      }

      // Fallback: exact match or easter egg (preserves existing behavior)
      if (pinned.value) {
        addPackage(pinned.value)
      } else if (repeatProject.value) {
        if (count) highlightedIndex.value = 0
      } else if (showNoDependencyOption.value) {
        addPackage(NO_DEPENDENCY_ID)
      } else {
        pendingEnter.value = true
        if (status.value === 'error') retry()
      }
      break
    }

    case 'Escape':
      inputValue.value = ''
      highlightedIndex.value = -1
      break
  }
}

// Reset highlight when user types
watch(
  inputValue,
  () => {
    pendingEnter.value = false
    highlightedIndex.value = -1
  },
  { flush: 'sync' },
)

// Scroll highlighted item into view
watch(highlightedIndex, index => {
  if (index >= 0 && listRef.value) {
    const items = listRef.value.querySelectorAll('[data-navigable]')
    const item = items[index] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }
})

const containerRef = useTemplateRef('containerRef')

onClickOutside(containerRef, () => {
  isInputFocused.value = false
  highlightedIndex.value = -1
})
</script>

<template>
  <div class="space-y-3">
    <!-- Selected packages -->
    <ul
      v-if="packages.length > 0"
      ref="selectedRef"
      class="border border-border rounded-lg bg-bg-subtle divide-y divide-border"
    >
      <CompareProjectRow
        v-for="[project, releases] in projects"
        :key="project"
        :name="project"
        :version="releases.length === 1 ? releases[0]?.version : undefined"
      >
        <span
          v-for="{ spec, index, name, version, options } in releases"
          :key="index"
          class="flex min-w-0 max-w-full items-center gap-1"
        >
          <span class="relative flex min-w-0 max-w-72 items-center">
            <SelectBase
              :model-value="version ?? ''"
              :aria-label="$t('compare.selector.version', { package: name, column: index + 1 })"
              size="none"
              class="min-w-0 appearance-none rounded-md text-xs text-ellipsis ps-2.5 pe-6 py-1.75 max-sm:min-h-11 active:border-accent"
              @update:model-value="changeVersion(index, name, $event)"
            >
              <option value="" :disabled="!!version && packages.includes(name)">
                {{ $t('compare.selector.latest') }}
              </option>
              <option
                v-for="option in options"
                :key="option.version"
                :value="option.version"
                :disabled="spec !== option.spec && packages.includes(option.spec)"
              >
                {{ option.label }}
              </option>
            </SelectBase>
            <span
              aria-hidden="true"
              class="i-lucide:chevron-down absolute inset-ie-2 size-3.5 pointer-events-none"
            />
          </span>
          <ButtonBase
            size="sm"
            :aria-label="$t('compare.selector.remove_package', { package: spec })"
            class="size-8 shrink-0 !p-0 !text-base max-sm:size-11 active:bg-fg/15"
            :data-remove="spec"
            classicon="i-lucide:x"
            @click="removePackage(index, $event)"
          />
        </span>
      </CompareProjectRow>
      <li
        v-if="packages.includes(NO_DEPENDENCY_ID)"
        class="flex items-center justify-between gap-3 p-3 sm:px-4"
      >
        <span class="text-sm text-accent italic flex items-center gap-1.5">
          <span class="i-lucide:leaf w-3.5 h-3.5" aria-hidden="true" />
          {{ $t('compare.no_dependency.label') }}
        </span>
        <ButtonBase
          size="sm"
          :aria-label="
            $t('compare.selector.remove_package', { package: $t('compare.no_dependency.label') })
          "
          class="size-8 shrink-0 !p-0 !text-base max-sm:size-11 active:bg-fg/15"
          :data-remove="NO_DEPENDENCY_ID"
          classicon="i-lucide:x"
          @click="removePackage(packages.indexOf(NO_DEPENDENCY_ID), $event)"
        />
      </li>
    </ul>

    <!-- Add package input -->
    <div v-if="packages.length < maxPackages" ref="containerRef" class="relative">
      <div class="relative group flex items-center">
        <label for="package-search" class="sr-only">
          {{ $t('compare.selector.search_label') }}
        </label>
        <span
          class="absolute inset-is-3 text-fg-subtle font-mono text-md pointer-events-none transition-colors duration-200 motion-reduce:transition-none [.group:hover:not(:focus-within)_&]:text-fg/80 group-focus-within:text-accent z-1"
        >
          /
        </span>
        <InputBase
          id="package-search"
          v-model="inputValue"
          type="text"
          :placeholder="
            packages.length === 0
              ? $t('compare.selector.search_first')
              : $t('compare.selector.search_add')
          "
          no-correct
          class="w-full min-w-25 ps-7"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="showResults"
          :aria-controls="showResults ? 'package-results' : undefined"
          :aria-activedescendant="
            showResults && highlightedIndex >= 0 ? 'package-result-' + highlightedIndex : undefined
          "
          @blur="isInputFocused = false"
          ref="inputRef"
          @focus="isInputFocused = true"
          @keydown="handleKeydown"
        />
      </div>

      <!-- Search results dropdown -->
      <Transition
        enter-active-class="transition-opacity duration-150"
        enter-from-class="opacity-0"
        leave-active-class="transition-opacity duration-100"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div
          v-if="showResults"
          ref="listRef"
          class="absolute top-full inset-x-0 mt-1 bg-bg-elevated border border-border rounded-lg shadow-lg z-50 overflow-hidden"
          @mousedown.prevent
        >
          <ScrollArea
            id="package-results"
            role="listbox"
            tabindex="-1"
            :aria-label="$t('compare.selector.search_label')"
            class="px-0.5 max-h-64"
          >
            <!-- No dependency option (easter egg with James) -->
            <ButtonBase
              v-if="showNoDependencyOption"
              id="package-result-0"
              role="option"
              tabindex="-1"
              :aria-selected="highlightedIndex === 0"
              data-navigable
              class="block w-full text-start !border-transparent"
              :class="highlightedIndex === 0 ? '!bg-accent/15' : ''"
              :aria-label="$t('compare.no_dependency.add_column')"
              @mouseenter="highlightedIndex = 0"
              @click="addPackage(NO_DEPENDENCY_ID)"
            >
              <span class="text-sm text-accent italic flex items-center gap-2">
                <span class="i-lucide:leaf w-4 h-4" aria-hidden="true" />
                {{ $t('compare.no_dependency.typeahead_title') }}
              </span>
              <span class="text-xs text-fg-muted truncate mt-0.5">
                {{ $t('compare.no_dependency.typeahead_description') }}
              </span>
            </ButtonBase>

            <div
              v-if="isSearching && navigableItems.length === 0"
              role="option"
              aria-disabled="true"
              class="px-4 py-3 text-sm text-fg-muted"
            >
              {{ $t('compare.selector.searching') }}
            </div>
            <ButtonBase
              v-for="(result, index) in filteredResults"
              :key="result.name"
              :id="'package-result-' + (index + resultIndexOffset)"
              role="option"
              tabindex="-1"
              :aria-selected="highlightedIndex === index + resultIndexOffset"
              data-navigable
              class="block w-full text-start my-0.5 !border-transparent"
              :class="highlightedIndex === index + resultIndexOffset ? '!bg-accent/15' : ''"
              @mouseenter="highlightedIndex = index + resultIndexOffset"
              @click="addPackage(result.name)"
            >
              <span class="font-mono text-sm text-fg block">{{ result.name }}</span>
              <span
                v-if="result.description"
                class="text-xs text-fg-muted truncate mt-0.5 w-full block"
              >
                {{ stripHtmlTags(decodeHtmlEntities(result.description)) }}
              </span>
            </ButtonBase>
          </ScrollArea>
        </div>
      </Transition>
    </div>

    <!-- Hint -->
    <p class="text-xs text-fg-subtle">
      {{
        $t('compare.selector.packages_selected', {
          count: numberFormatter.format(packages.length),
          max: numberFormatter.format(maxPackages),
        })
      }}
      <span v-if="packages.length < maxPackages">{{
        $t('compare.release_hint', { example: 'requests@2.32.5' })
      }}</span>
    </p>
    <i18n-t
      v-if="projects.size > 0"
      keypath="compare.projects.note"
      tag="p"
      scope="global"
      class="text-xs text-fg-subtle text-pretty"
    >
      <template #source>
        <LinkBase to="https://pypistats.org/">PyPI Stats</LinkBase>
      </template>
    </i18n-t>
  </div>
</template>
