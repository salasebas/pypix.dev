<script setup lang="ts">
import { PLATFORMS } from '#shared/pypi/environment'
import {
  NO_DEPENDENCY_ID,
  comparisonRelease,
  useComparisonSelection,
} from '~/composables/useComparisonSelection'
import { normalizePypiName } from '#shared/utils/pypi'
import FacetBarChart from '~/components/Compare/FacetBarChart.vue'
import type { CommandPaletteContextCommandInput } from '~/types/command-palette'
import FacetScatterChart from '~/components/Compare/FacetScatterChart.vue'

definePageMeta({
  name: 'compare',
  preserveScrollOnQuery: true,
})

const { locale } = useI18n()
const { copied, copy } = useClipboard({ copiedDuring: 2000 })

const packages = useComparisonSelection()

// Facet selection and info
const { selectedFacets, selectAll, deselectAll, isAllSelected, isNoneSelected } =
  useFacetSelection()

const { environment, resolutions, isResolving, calculate } = useDependencyResolution()

// Fetch comparison data
const { packagesData, histories, status, getFacetValues, isColumnLoading } = usePackageComparison(
  packages,
  resolutions,
)

// Fetch module replacement suggestions
const { noDepSuggestions, infoSuggestions, replacements } = useCompareReplacements(packages)

// Whether the "no dependency" baseline column is active
const showNoDependency = computed(() => packages.value.includes(NO_DEPENDENCY_ID))

// Build column definitions for real packages only (no-dep is handled separately by the grid)
const gridColumns = computed(() =>
  packages.value
    .map((pkg, i) => ({ pkg, originalIndex: i }))
    .filter(({ pkg }) => pkg !== NO_DEPENDENCY_ID)
    .map(({ pkg, originalIndex }) => {
      const { name, version } = packagesData.value[originalIndex]?.package ?? comparisonRelease(pkg)
      return {
        spec: pkg,
        name,
        version,
        replacement: replacements.value.get(pkg) ?? null,
      }
    }),
)

const projectNames = computed(() => [
  ...new Set(gridColumns.value.map(({ spec }) => normalizePypiName(comparisonRelease(spec).name))),
])

// Whether we can add the no-dep column (not already added and have room)
const canAddNoDep = computed(
  () => packages.value.length < MAX_PACKAGE_SELECTION && !packages.value.includes(NO_DEPENDENCY_ID),
)

// Add "no dependency" column to comparison
function addNoDep() {
  if (packages.value.length >= MAX_PACKAGE_SELECTION) return
  if (packages.value.includes(NO_DEPENDENCY_ID)) return
  packages.value = [...packages.value, NO_DEPENDENCY_ID]
}

// Get loading state for each column
const columnLoading = computed(() => packages.value.map((_, i) => isColumnLoading(i)))

const releases = computed(() =>
  packagesData.value.filter(data => data !== null).filter(data => !data.isNoDependency),
)
const availableExtras = computed(() =>
  releases.value.flatMap(data => data.release?.extras.map(normalizePypiName) ?? []),
)
const showsTotalDependencies = computed(() =>
  selectedFacets.value.some(facet => facet.id === 'totalDependencies'),
)
const canCalculateTotal = computed(
  () =>
    canCompare.value &&
    (showsTotalDependencies.value || comparisonView.value === 'charts') &&
    releases.value.length > 0,
)
const environmentLabel = computed(() => {
  const { python, platform, date, extras } = environment.value
  return [`Python ${python}`, PLATFORMS[platform].label, date, ...extras].join(', ')
})

function calculateTotals() {
  void calculate(releases.value.map(data => data.package))
}

function isFacetColumnLoading(facet: ComparisonFacet) {
  if (facet !== 'totalDependencies') return columnLoading.value
  return packagesData.value.map(
    (data, index) => columnLoading.value[index] || data?.resolution?.status === 'pending',
  )
}

const unavailable = computed(() =>
  packages.value.filter(
    (_, index) => status.value !== 'idle' && !isColumnLoading(index) && !packagesData.value[index],
  ),
)

// Makes sense to compare if there's 2 or more packages
const canCompare = computed(() => packages.value.length >= 2)

// Allow copying only after all data is loaded
const canCopyTable = computed(
  () => packagesData.value.length >= 1 && packagesData.value.every(data => data !== null),
)

const comparisonView = usePermalink<'table' | 'charts'>('view', 'table')
const hasChartableFacets = computed(() => selectedFacets.value.some(facet => facet.chartable))
const supportsDownloadTrends = false

// Extract headers from columns for facet rows
const gridHeaders = computed(() =>
  gridColumns.value.map(col => (col.version ? `${col.name}@${col.version}` : col.name)),
)

const tableHeaders = computed(() =>
  showNoDependency.value
    ? [...gridHeaders.value, $t('compare.no_dependency.label')]
    : gridHeaders.value,
)

/*
 * Convert the comparison grid data to a Markdown table.
 */
async function exportComparisonDataAsMarkdown() {
  const mdData: Array<Array<string>> = []
  const headers = ['', ...tableHeaders.value]
  mdData.push(headers)
  const maxLengths = headers.map(item => item.length)

  selectedFacets.value.forEach((facet, index) => {
    const label =
      facet.id === 'totalDependencies' ? `${facet.label} (${environmentLabel.value})` : facet.label
    const data = getFacetValues(facet.id)
    mdData.push([
      label,
      ...data.map(item =>
        item?.type === 'date'
          ? new Date(item.display).toLocaleDateString(locale.value, {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })
          : item?.display || '–',
      ),
    ])
    mdData?.[index + 1]?.forEach((item, itemIndex) => {
      if (item.length > (maxLengths?.[itemIndex] || 0)) {
        maxLengths[itemIndex] = item.length
      }
    })
  })

  const markdown = mdData.reduce((result, row, index) => {
    // replacing pipe `|` with `ǀ` (U+01C0 Latin Letter Dental Click) to avoid breaking tables
    result += `| ${row
      .map((el, ind) =>
        el
          .padEnd(maxLengths[ind] || 0, ' ')
          .replace(/\|/g, 'ǀ')
          .replace(/[\r\n]+/g, ' '),
      )
      .join(' | ')} |`
    if (index === 0) {
      result += `\n|`
      maxLengths.forEach(len => (result += ` ${'-'.padEnd(len, '-')} |`))
    }
    result += `\n`
    return result
  }, '')

  await copy(markdown)
}

defineOgImage(
  'Compare.takumi',
  {
    packages: () => packages.value.toSorted((a, b) => a.localeCompare(b)),
    emptyDescription: () => $t('compare.packages.meta_description_empty'),
  },
  { alt: () => $t('compare.packages.meta_description_empty') },
)

const { announce } = useCommandPalette()

useCommandPaletteContextCommands(
  computed((): CommandPaletteContextCommandInput[] => {
    const commands: CommandPaletteContextCommandInput[] = [
      {
        id: 'compare-select-all',
        group: 'actions',
        label: $t('compare.facets.select_all'),
        keywords: [$t('compare.packages.section_facets')],
        iconClass: 'i-lucide:list-checks',
        action: () => {
          selectAll()
          announce($t('command_palette.announcements.facets_all_selected'))
        },
      },
      {
        id: 'compare-deselect-all',
        group: 'actions',
        label: $t('compare.facets.deselect_all'),
        keywords: [$t('compare.packages.section_facets')],
        iconClass: 'i-lucide:list-x',
        action: () => {
          deselectAll()
          announce($t('command_palette.announcements.facets_all_deselected'))
        },
      },
    ]

    if (canCalculateTotal.value) {
      commands.push({
        id: 'compare-calculate-total-dependencies',
        group: 'actions',
        label: $t('compare.resolution.command'),
        keywords: [$t('compare.facets.items.totalDependencies.label')],
        iconClass: 'i-lucide:calculator',
        action: calculateTotals,
      })
    }

    if (canCompare.value && canCopyTable.value) {
      commands.push({
        id: 'compare-copy-markdown',
        group: 'actions',
        label: $t('compare.packages.copy_as_markdown'),
        keywords: [$t('compare.packages.section_comparison')],
        iconClass: 'i-lucide:copy',
        action: async () => {
          await exportComparisonDataAsMarkdown()
          announce($t('command_palette.announcements.copied_to_clipboard'))
        },
      })
    }

    if (canCompare.value && hasChartableFacets.value) {
      commands.push(
        {
          id: 'compare-view-table',
          group: 'actions',
          label: $t('compare.packages.table_view'),
          keywords: [$t('compare.packages.section_comparison')],
          iconClass: 'i-lucide:table',
          active: comparisonView.value === 'table',
          action: () => {
            comparisonView.value = 'table'
            announce(
              $t('command_palette.announcements.view_switched', {
                view: $t('compare.packages.table_view'),
              }),
            )
          },
        },
        {
          id: 'compare-view-charts',
          group: 'actions',
          label: $t('compare.packages.charts_view'),
          keywords: [$t('compare.packages.section_comparison')],
          iconClass: 'i-lucide:chart-bar-decreasing',
          active: comparisonView.value === 'charts',
          action: () => {
            comparisonView.value = 'charts'
            announce(
              $t('command_palette.announcements.view_switched', {
                view: $t('compare.packages.charts_view'),
              }),
            )
          },
        },
      )
    }

    return commands
  }),
)

useSeoMeta({
  title: () =>
    packages.value.length > 0
      ? $t('compare.packages.meta_title', { packages: packages.value.join(' vs ') })
      : $t('compare.packages.meta_title_empty'),
  ogTitle: () =>
    packages.value.length > 0
      ? $t('compare.packages.meta_title', { packages: packages.value.join(' vs ') })
      : $t('compare.packages.meta_title_empty'),
  twitterTitle: () =>
    packages.value.length > 0
      ? $t('compare.packages.meta_title', { packages: packages.value.join(' vs ') })
      : $t('compare.packages.meta_title_empty'),
  description: () =>
    packages.value.length > 0
      ? $t('compare.packages.meta_description', { packages: packages.value.join(', ') })
      : $t('compare.packages.meta_description_empty'),
  ogDescription: () =>
    packages.value.length > 0
      ? $t('compare.packages.meta_description', { packages: packages.value.join(', ') })
      : $t('compare.packages.meta_description_empty'),
  twitterDescription: () =>
    packages.value.length > 0
      ? $t('compare.packages.meta_description', { packages: packages.value.join(', ') })
      : $t('compare.packages.meta_description_empty'),
})
</script>

<template>
  <main class="container flex-1 py-12 sm:py-16 w-full">
    <div class="max-w-2xl mx-auto">
      <header class="mb-12">
        <div class="flex items-baseline justify-between gap-4 mb-4">
          <h1 class="font-mono text-3xl sm:text-4xl font-medium">
            {{ $t('compare.packages.title') }}
          </h1>
          <BackButton />
        </div>
        <p class="text-fg-muted text-lg">
          {{ $t('compare.packages.tagline') }}
        </p>
      </header>

      <!-- Package selector -->
      <section class="mb-8" aria-labelledby="packages-heading">
        <h2 id="packages-heading" class="text-xs text-fg-subtle uppercase tracking-wider mb-3">
          {{ $t('compare.packages.section_packages') }}
        </h2>
        <ComparePackageSelector
          v-model="packages"
          :max="MAX_PACKAGE_SELECTION"
          :histories="histories"
        />
        <p
          v-for="spec in unavailable"
          :key="spec"
          role="alert"
          class="text-fg-muted [overflow-wrap:anywhere]"
        >
          {{ $t('compare.release_error', { release: spec }) }}
        </p>

        <!-- "No dep" replacement suggestions (native, simple) -->
        <div v-if="noDepSuggestions.length > 0" class="mt-3 space-y-2">
          <CompareReplacementSuggestion
            v-for="suggestion in noDepSuggestions"
            :key="suggestion.forPackage"
            :package-name="suggestion.forPackage"
            :replacement="suggestion.replacement"
            variant="nodep"
            :show-action="canAddNoDep"
            @add-no-dep="addNoDep"
          />
        </div>

        <!-- Informational replacement suggestions (documented) -->
        <div v-if="infoSuggestions.length > 0" class="mt-3 space-y-2">
          <CompareReplacementSuggestion
            v-for="suggestion in infoSuggestions"
            :key="suggestion.forPackage"
            :package-name="suggestion.forPackage"
            :replacement="suggestion.replacement"
            variant="info"
          />
        </div>
      </section>

      <!-- Facet selector -->
      <section class="mb-8" aria-labelledby="facets-heading">
        <div class="flex items-center gap-2 mb-3">
          <h2 id="facets-heading" class="text-xs text-fg-subtle uppercase tracking-wider">
            {{ $t('compare.packages.section_facets') }}
          </h2>
          <ButtonBase
            size="sm"
            :aria-pressed="isAllSelected"
            :disabled="isAllSelected"
            :aria-label="$t('compare.facets.select_all')"
            @click="selectAll"
          >
            {{ $t('compare.facets.all') }}
          </ButtonBase>
          <span class="text-3xs text-fg-muted/40" aria-hidden="true">/</span>
          <ButtonBase
            size="sm"
            :aria-pressed="isNoneSelected"
            :disabled="isNoneSelected"
            :aria-label="$t('compare.facets.deselect_all')"
            @click="deselectAll"
          >
            {{ $t('compare.facets.none') }}
          </ButtonBase>
        </div>
        <CompareFacetSelector />
      </section>

      <!-- Comparison grid -->
      <section v-if="canCompare" class="mt-10" aria-labelledby="comparison-heading">
        <CopyToClipboardButton
          v-if="canCopyTable"
          :copied="copied"
          :copy-text="$t('compare.packages.copy_as_markdown')"
          class="mb-4"
          :button-attrs="{ class: 'hidden md:inline-flex' }"
          @click="exportComparisonDataAsMarkdown"
        >
          <h2 id="comparison-heading" class="text-xs text-fg-subtle uppercase tracking-wider">
            {{ $t('compare.packages.section_comparison') }}
          </h2>
        </CopyToClipboardButton>

        <h2
          v-else
          id="comparison-heading"
          class="text-xs text-fg-subtle uppercase tracking-wider mb-4"
        >
          {{ $t('compare.packages.section_comparison') }}
        </h2>

        <div
          v-if="
            (status === 'pending' || status === 'idle') &&
            (!packagesData || packagesData.every(p => p === null))
          "
          class="flex items-center justify-center py-12"
        >
          <LoadingSpinner :text="$t('compare.packages.loading')" />
        </div>

        <div v-else-if="packagesData && packagesData.some(p => p !== null)">
          <CompareResolutionForm
            v-if="canCalculateTotal"
            v-model="environment"
            :available-extras="availableExtras"
            :releases="releases"
            :is-resolving="isResolving"
            @calculate="calculateTotals"
          />

          <!-- View tabs -->
          <TabRoot
            v-model="comparisonView"
            default-value="table"
            id-prefix="comparison"
            class="mt-4"
          >
            <TabList :ariaLabel="$t('compare.packages.section_comparison')">
              <TabItem value="table" tab-id="comparison-tab-table" icon="i-lucide:table">
                {{ $t('compare.packages.table_view') }}
              </TabItem>
              <TabItem
                value="charts"
                tab-id="comparison-tab-charts"
                icon="i-lucide:chart-bar-decreasing"
              >
                {{ $t('compare.packages.charts_view') }}
              </TabItem>
            </TabList>

            <!-- Data table -->
            <TabPanel value="table" panel-id="comparison-panel-table">
              <!-- Desktop: Grid layout -->
              <div class="hidden md:block overflow-x-auto mt-4">
                <CompareComparisonGrid
                  :columns="gridColumns"
                  :show-no-dependency="showNoDependency"
                >
                  <CompareFacetRow
                    v-for="facet in selectedFacets"
                    :key="facet.id"
                    :label="facet.label"
                    :description="facet.description"
                    :values="getFacetValues(facet.id)"
                    :column-loading="isFacetColumnLoading(facet.id)"
                    :bar="facet.id !== 'lastUpdated'"
                    :headers="tableHeaders"
                  />
                </CompareComparisonGrid>
              </div>

              <!-- Mobile: Card-based layout -->
              <div class="md:hidden space-y-3 mt-4">
                <CompareFacetCard
                  v-for="facet in selectedFacets"
                  :key="facet.id"
                  :label="facet.label"
                  :description="facet.description"
                  :values="getFacetValues(facet.id)"
                  :column-loading="isFacetColumnLoading(facet.id)"
                  :bar="facet.id !== 'lastUpdated'"
                  :headers="tableHeaders"
                />
              </div>
              <Disclosure
                v-if="packagesData.some(data => data?.release)"
                class="py-4"
                :title="$t('compare.requirements')"
              >
                <div class="grid gap-6 py-4 sm:grid-cols-2 text-sm">
                  <template v-for="(data, index) in packagesData" :key="packages[index]">
                    <section v-if="data?.release" class="min-w-0 space-y-2">
                      <h2 class="font-mono [overflow-wrap:anywhere]">{{ gridHeaders[index] }}</h2>
                      <PypiRequirements :release="data.release" />
                    </section>
                  </template>
                </div>
              </Disclosure>
            </TabPanel>

            <!-- Charts: per-facet bars & scatter -->
            <TabPanel value="charts" panel-id="comparison-panel-charts">
              <div
                v-if="selectedFacets.some(facet => facet.chartable)"
                class="sm:grid grid-cols-2 gap-x-4"
              >
                <div
                  v-for="facet in selectedFacets.filter(facet => facet.chartable)"
                  :key="facet.id"
                  class="my-6"
                >
                  <p
                    v-if="
                      facet.id === 'packageSize' &&
                      packagesData.some(data => data?.packageSize === null)
                    "
                    class="font-mono text-sm text-fg-muted"
                  >
                    {{ facet.label }} · {{ $t('compare.facets.values.incompatible') }}
                  </p>
                  <FacetBarChart
                    v-else
                    :values="getFacetValues(facet.id)"
                    :packages="gridHeaders"
                    :label="facet.label"
                    :description="facet.description"
                  />
                </div>
              </div>
              <p v-else class="py-12 text-center text-fg-subtle">
                {{ $t('compare.packages.no_chartable_data') }}
              </p>
              <div>
                <FacetScatterChart
                  v-if="packages.length"
                  :packages-data="packagesData.slice(0, gridHeaders.length)"
                  :packages="gridHeaders"
                />
              </div>
            </TabPanel>
          </TabRoot>

          <template v-if="supportsDownloadTrends">
            <h2
              id="trends-comparison-heading"
              class="text-xs text-fg-subtle uppercase tracking-wider mb-4 mt-10"
            >
              {{ $t('compare.facets.trends.title') }}
            </h2>

            <CompareLineChart :packages="gridHeaders" />
          </template>
        </div>
        <p v-else class="text-center py-12 text-fg-muted">{{ $t('compare.packages.error') }}</p>

        <CompareProjects :names="projectNames" class="mt-10" />
      </section>

      <!-- Empty state -->
      <section
        v-else
        class="text-center px-1.5 py-16 border border-dashed border-border-hover rounded-lg"
      >
        <div
          class="i-lucide:git-compare w-12 h-12 text-fg-subtle mx-auto mb-4"
          aria-hidden="true"
        />
        <h2 class="font-mono text-lg text-fg-muted mb-2">
          {{ $t('compare.packages.empty_title') }}
        </h2>
        <p class="text-sm text-fg-subtle max-w-md mx-auto">
          {{ $t('compare.packages.empty_description') }}
        </p>
      </section>
    </div>
  </main>
</template>

<style scoped>
#comparison-panel-charts :deep(.facet-bar) {
  container-type: inline-size;
}

#comparison-panel-charts :deep(.vue-ui-user-options-drawer) {
  flex-direction: row;
  gap: 0.375rem;
  background: transparent !important;
  box-shadow: none;
}

#comparison-panel-charts :deep(.facet-bar .vue-ui-user-options-drawer:popover-open) {
  transform: translate(calc(50% - 50cqi), -6px);
}

#comparison-panel-charts :deep(.facet-bar .vue-ui-user-options:has(:popover-open)::before) {
  content: '';
  position: absolute;
  z-index: -1;
  top: 26px;
  right: calc(10cqi - 1px);
  width: calc(80cqi + 2px);
  height: 38px;
  background: var(--bg);
  pointer-events: none;
}

#comparison-panel-charts :deep(.vue-ui-scatter .vue-ui-user-options-drawer:popover-open) {
  transform: translate(-2.5rem, -36px);
}

#comparison-panel-charts :deep(.vue-ui-user-options > [role='button']),
#comparison-panel-charts :deep(.vue-ui-user-options-button) {
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  color: var(--fg-muted);
}

#comparison-panel-charts :deep(.vue-ui-user-options > [role='button']) {
  height: 32px !important;
  margin-top: 2px;
}

#comparison-panel-charts :deep(.vue-ui-user-options-button) {
  width: 3.25rem;
  height: 2rem;
  background: var(--bg-elevated);
  border-color: var(--border-hover);
  color: var(--fg);
  font-size: 0.8125rem;
  font-weight: 500;
}

#comparison-panel-charts :deep(.vue-ui-user-options :is([role='button'], button):focus-visible) {
  outline: 2px solid var(--accent) !important;
  outline-offset: 1px;
}

#comparison-panel-charts :deep(.vue-ui-user-options:has(:popover-open) > [role='button']),
#comparison-panel-charts :deep(.vue-ui-user-options :is([role='button'], button):hover) {
  background: color-mix(in oklch, var(--fg) 12%, var(--bg)) !important;
  color: var(--fg);
}

#comparison-panel-charts :deep(.vue-ui-user-options :is([role='button'], button):active) {
  background: color-mix(in oklch, var(--accent) 24%, var(--bg)) !important;
}

#comparison-panel-charts :deep(.vue-ui-user-options-button .button-info-right) {
  inset: auto auto calc(100% + 2.25rem) 50%;
  transform: translateX(-50%);
  border: 1px solid var(--border-hover);
  border-radius: var(--radius-md);
}
</style>
