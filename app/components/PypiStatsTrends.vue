<script setup lang="ts">
import type { PypiStats, PypiStatsSeries } from '#shared/types/pypi-stats'
import { useRouteQuery } from '@vueuse/router'
import {
  downloadTrends,
  METADATA_COUNTING_END,
  statsPeriods,
  type StatsPeriod,
} from '#shared/utils/pypi-stats'

type Series = Exclude<PypiStatsSeries, 'recent'>
const props = defineProps<{ name: string }>()
const emit = defineEmits<{ retry: [] }>()
const { t, n, locale } = useI18n()

function useSeries(series: Series) {
  return useLazyFetch<PypiStats>(`/api/pypi/stats/${encodeURIComponent(props.name)}/${series}`, {
    server: false,
    immediate: false,
    retry: 0,
  })
}

const requests = {
  overall: useSeries('overall'),
  version: useSeries('version'),
  python_major: useSeries('python_major'),
  python_minor: useSeries('python_minor'),
  system: useSeries('system'),
} satisfies Record<Series, ReturnType<typeof useSeries>>
const views = computed(() => ({
  overall: { label: t('pypi_stats.overall'), short: t('pypi_stats.all_short') },
  version: { label: t('pypi_stats.version'), short: t('pypi_stats.version_short') },
  python_major: { label: t('pypi_stats.major'), short: t('pypi_stats.major_short') },
  python_minor: { label: t('pypi_stats.minor'), short: t('pypi_stats.minor_short') },
  system: { label: t('pypi_stats.system'), short: t('pypi_stats.system_short') },
}))
const view = shallowRef<Series>('overall')
const days = useRouteQuery('days', undefined, {
  mode: 'replace',
  transform: {
    get: (value?: string | number): StatsPeriod =>
      statsPeriods.find(period => period === Number(value)) ?? 180,
    set: (value: StatsPeriod) => value,
  },
})
const periodOptions = computed(() =>
  statsPeriods.map(value => ({ value, label: t('pypi_stats.days', { days: n(value) }) })),
)
const zoom = useChartZoom(days)
const compactNumberFormatter = useCompactNumberFormatter()
const display = shallowRef<'heatmap' | 'chart' | 'table'>('heatmap')
const displayOptions = computed(
  () =>
    [
      { value: 'heatmap', label: t('pypi_stats.heatmap'), icon: 'i-lucide:calendar-days' },
      { value: 'chart', label: t('pypi_stats.chart'), icon: 'i-lucide:chart-no-axes-column' },
      { value: 'table', label: t('pypi_stats.table'), icon: 'i-lucide:table' },
    ] as const,
)
const category = shallowRef<string>()
const request = computed(() => requests[view.value])
const hasFailed = computed(() => request.value.status.value === 'error')

function selectSeries(series: Series) {
  if (view.value !== series) category.value = undefined
  view.value = series
  if (request.value.status.value === 'idle') request.value.execute()
}

function retry() {
  request.value.execute()
  emit('retry')
}

onMounted(() => selectSeries(view.value))

const now = Date.now()
const history = computed(() => request.value.data.value)
const rows = computed(() => {
  if (!history.value || history.value.series === 'recent') return []
  return downloadTrends({ history: history.value, days: days.value, now })
})
const selected = computed(
  () => rows.value.find(row => row.category === category.value) ?? rows.value[0],
)
const dateFormat = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }),
)
const points = computed(() =>
  selected.value?.daily.map(day => ({
    ...day,
    label: dateFormat.value.format(new Date(day.date)),
    count: dayCount(day),
  })),
)
const visiblePoints = computed(() => points.value?.slice(zoom.visible.start, zoom.visible.end + 1))

const visibleCounts = computed(
  () =>
    visiblePoints.value?.flatMap(({ downloads }) => (downloads === null ? [] : [downloads])) ?? [],
)
const visibleTotal = computed(() => visibleCounts.value.reduce((sum, count) => sum + count, 0))

const renderImage = computed(() => {
  const bars = visiblePoints.value?.map(({ label, downloads }) => ({ label, value: downloads }))
  if (!selected.value || !bars?.length) return
  const category = categoryName(selected.value.category)
  const source =
    view.value === 'version'
      ? 'ClickPy (clickpy.clickhouse.com, CC BY 4.0)'
      : 'PyPI Stats (pypistats.org)'
  return async () => {
    const { renderBarChartPng } = await import('~/utils/chart-png')
    return renderBarChartPng({
      title: t('pypi_stats.image_title', { name: props.name }),
      subtitle: `${category} · ${bars[0]?.label} – ${bars.at(-1)?.label} (UTC)`,
      unit: t('pypi_stats.unit'),
      source: t('pypi_stats.source', { source }),
      missingLabel: t('pypi_stats.missing'),
      bars,
      formatValue: value => compactNumberFormatter.value.format(value),
    })
  }
})
const filename = computed(() => {
  const range = [visiblePoints.value?.[0]?.date, visiblePoints.value?.at(-1)?.date]
  return `${[props.name, selected.value?.category, ...range, 'downloads'].join('_')}.png`
})
const crossesCountingChange = computed(
  () => now - (days.value - zoom.visible.start) * 86_400_000 < Date.parse(METADATA_COUNTING_END),
)

function dayCount({ downloads, incomplete }: { downloads: number | null; incomplete: boolean }) {
  if (downloads === null) return incomplete ? t('pypi_stats.incomplete') : t('pypi_stats.missing')
  return incomplete ? `${n(downloads)} · ${t('pypi_stats.incomplete')}` : n(downloads)
}

function categoryName(value: string) {
  if (view.value === 'overall') return t('pypi_stats.overall')
  if (view.value === 'version') return value === 'other' ? t('pypi_stats.other_versions') : value
  if (value === 'null') return t('pypi_overview.unknown')
  if (value === 'other') return t('pypi_stats.other')
  return view.value === 'system' ? value : `Python ${value}`
}
</script>

<template>
  <div class="trends flex flex-col gap-3 border-t border-border">
    <div class="filters flex flex-wrap items-center justify-between gap-x-3">
      <div class="tabs flex" role="group" :aria-label="t('pypi_stats.view')">
        <button
          v-for="(option, key) in views"
          :key="key"
          type="button"
          :title="option.label"
          :aria-pressed="view === key"
          @click="selectSeries(key)"
        >
          <SelectionIndicator v-if="view === key" variant="underline" class="bg-accent" />
          {{ option.short }}
        </button>
      </div>
      <SegmentedControl
        v-model="days"
        :label="t('pypi_stats.period')"
        :options="periodOptions"
        compact
      />
    </div>
    <p v-if="history && !selected" role="status">{{ t('pypi_stats.empty') }}</p>
    <template v-else>
      <ChartFrame :zoom :filename :render-image>
        <template #heading>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3
              v-if="selected"
              class="summary flex flex-wrap items-baseline gap-x-2"
              aria-live="polite"
            >
              <span class="font-medium tracking-tight">{{ categoryName(selected.category) }}</span>
              <span class="text-fg-muted text-sm">{{
                visibleCounts.length
                  ? t('pypi_stats.total', { count: n(visibleTotal) }, visibleTotal)
                  : t('pypi_stats.missing')
              }}</span>
            </h3>
            <p v-else class="summary text-fg-muted" role="status">
              {{ hasFailed ? views[view].label : t('common.loading') }}
            </p>
            <SegmentedControl
              v-model="display"
              :label="t('pypi_stats.display')"
              :options="displayOptions"
            />
          </div>
        </template>
        <div
          v-if="hasFailed"
          role="status"
          class="flex flex-col items-center justify-center gap-3 px-4 bg-bg-subtle text-center text-fg-muted text-pretty"
        >
          {{
            view === 'version' ? t('pypi_stats.version_unavailable') : t('pypi_stats.unavailable')
          }}
          <ButtonBase size="sm" class="min-h-11 sm:min-h-8" @click="retry">{{
            t('common.retry')
          }}</ButtonBase>
        </div>
        <div
          v-else-if="!selected || !points || !visiblePoints"
          aria-hidden="true"
          class="bg-bg-subtle"
        />
        <div v-else-if="display === 'table'" class="flex flex-col">
          <div aria-hidden="true" class="head flex justify-between">
            <span>{{ t('pypi_stats.date') }}</span>
            <span>{{ t('pypi_stats.downloads') }}</span>
          </div>
          <PypiStatsScroll
            :key="`${zoom.visible.start}-${zoom.visible.end}`"
            role="region"
            :aria-label="t('pypi_stats.table')"
            tabindex="0"
          >
            <table class="w-full text-end">
              <caption class="sr-only">
                {{ categoryName(selected.category) }}
              </caption>
              <thead class="sr-only">
                <tr>
                  <th scope="col">{{ t('pypi_stats.date') }}</th>
                  <th scope="col">{{ t('pypi_stats.downloads') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="point in visiblePoints.toReversed()"
                  :key="point.date"
                  class="border-b border-border-subtle"
                >
                  <th scope="row" class="text-start font-normal">{{ point.label }}</th>
                  <td>{{ point.count }}</td>
                </tr>
              </tbody>
            </table>
          </PypiStatsScroll>
        </div>
        <PypiStatsHeatmap
          v-else-if="display === 'heatmap'"
          :label="categoryName(selected.category)"
          :points
          :zoom
        />
        <PypiStatsChart v-else :label="categoryName(selected.category)" :points :zoom />
        <template #note>
          <p v-if="crossesCountingChange" class="text-xs text-fg-muted text-pretty">
            <i18n-t keypath="pypi_stats.counting_change" scope="global">
              <template #date>{{ dateFormat.format(new Date(METADATA_COUNTING_END)) }}</template>
              <template #link>
                <LinkBase to="https://blog.pypi.org/posts/2026-08-31-download-counts/">{{
                  t('pypi_stats.counting_change_link')
                }}</LinkBase>
              </template>
            </i18n-t>
          </p>
        </template>
      </ChartFrame>
      <div v-if="view !== 'overall' && !hasFailed" class="breakdown">
        <div class="head columns" aria-hidden="true">
          <span>{{ views[view].label }}</span>
          <span class="coverage">{{ t('pypi_stats.coverage') }}</span>
          <span class="coverage-short">{{ t('pypi_stats.coverage_short') }}</span>
          <span>{{ t('pypi_stats.downloads') }}</span>
        </div>
        <div v-if="!selected" aria-hidden="true">
          <div v-for="i in 5" :key="i" class="h-11 border-b border-border-subtle" />
        </div>
        <PypiStatsScroll
          v-else
          :key="view"
          role="group"
          :aria-label="views[view].label"
          class="max-h-60"
        >
          <button
            v-for="row in rows"
            :key="row.category"
            type="button"
            class="row columns w-full min-h-11 items-center border-b border-border-subtle"
            :aria-pressed="selected.category === row.category"
            @click="category = row.category"
          >
            <span class="name flex items-center font-medium">
              <span
                class="i-lucide:check shrink-0"
                :class="{ invisible: selected.category !== row.category }"
                aria-hidden="true"
              />
              {{ categoryName(row.category) }}
            </span>
            <span class="text-fg-muted">
              {{ n(row.reported) }}/{{ n(days) }}
              <span class="sr-only">{{ t('pypi_stats.coverage') }}</span>
            </span>
            <span
              >{{ n(row.total) }} <span class="sr-only">{{ t('pypi_stats.downloads') }}</span></span
            >
          </button>
        </PypiStatsScroll>
      </div>
    </template>
    <p v-if="view === 'version'" class="text-xs text-fg-muted">
      <i18n-t keypath="pypi_stats.version_source" scope="global">
        <template #source>
          <LinkBase :to="`https://clickpy.clickhouse.com/dashboard/${encodeURIComponent(name)}`"
            >ClickPy</LinkBase
          >
        </template>
        <template #license>
          <LinkBase to="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</LinkBase>
        </template>
      </i18n-t>
    </p>
    <div class="flex flex-wrap gap-x-3 gap-y-1 min-h-4 text-xs text-fg-muted">
      <PypiStatsRefresh v-if="history" :stats="history" />
      <p v-if="visiblePoints && visibleCounts.length < visiblePoints.length" role="status">
        {{
          t('pypi_stats.partial', {
            count: n(visibleCounts.length),
            days: n(visiblePoints.length),
          })
        }}
      </p>
    </div>
    <PypiStatsEmbed :name :days />
  </div>
</template>

<style scoped>
.trends {
  --inset: clamp(0.25rem, 2cqi, 0.75rem);
  margin-block-start: 1.5rem;
}

button {
  cursor: pointer;
  touch-action: manipulation;
}

.filters {
  border-block-end: 1px solid var(--border);
}

.tabs {
  gap: 1.25rem;
}

.tabs button {
  position: relative;
  min-inline-size: 1.5rem;
  min-block-size: 3.25rem;
  border-block-end: 2px solid transparent;
  color: var(--fg-muted);
  padding-inline: 0.125rem;
}

.tabs [aria-pressed='true'] {
  color: var(--accent);
}

.row[aria-pressed='true'] .name {
  color: var(--accent);
}

.summary {
  font-size: 1rem;
}

.canvas {
  block-size: clamp(11rem, 36cqi, 12.625rem);
}

.head {
  flex: none;
  padding-block-end: 0.375rem;
  border-block-end: 1px solid var(--border);
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--fg-muted);
}

.head,
.row,
td,
th {
  padding-inline: var(--inset);
}

td,
th {
  padding-block: 0.5rem;
}

.breakdown {
  margin-block-start: 0.5rem;
}

.coverage-short {
  display: none;
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(7.5ch, 0.8fr) minmax(13ch, 1fr);
  gap: 0.75rem;
  text-align: end;
}

.columns > :first-child {
  text-align: start;
}

.name {
  gap: 0.5rem;
}

.row[aria-pressed='true'] {
  background: color-mix(in oklch, var(--accent) 8%, var(--bg));
}

.row:focus-visible {
  outline-offset: -3px !important;
}

.row:active {
  background: var(--bg-muted);
}

@media (hover: hover) and (pointer: fine) {
  .tabs button:hover {
    color: var(--accent);
  }

  .row[aria-pressed='false']:hover,
  tbody tr:hover {
    background: var(--bg-subtle);
  }
}

@container (width < 35rem) {
  .filters {
    border: 0;
    gap: 0.75rem;
  }

  .tabs {
    inline-size: 100%;
    justify-content: space-between;
    gap: 0.25rem;
    border-block-end: 1px solid var(--border);
  }

  .tabs button,
  table,
  .row {
    font-size: clamp(0.75rem, 4cqi, 0.8125rem);
  }

  .summary {
    inline-size: 100%;
    justify-content: space-between;
    font-size: 0.875rem;
  }

  .summary span:last-child {
    font-size: 0.75rem;
  }

  .coverage {
    display: none;
  }

  .coverage-short {
    display: block;
  }

  .columns {
    grid-template-columns: minmax(0, 1.2fr) 3.5rem minmax(6rem, 1fr);
    gap: 0.25rem;
  }

  .name {
    gap: 0.25rem;
  }
}
</style>
