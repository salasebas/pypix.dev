<script setup lang="ts">
import type { PypiStats, PypiStatsSeries } from '#shared/types/pypi-stats'
import { downloadTrends, statsPeriods } from '~/utils/pypi-stats'

type Series = Exclude<PypiStatsSeries, 'recent'>
const props = defineProps<{ name: string }>()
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
  python_major: useSeries('python_major'),
  python_minor: useSeries('python_minor'),
  system: useSeries('system'),
} satisfies Record<Series, ReturnType<typeof useSeries>>
const views = computed(() => ({
  overall: { label: t('pypi_stats.overall'), short: t('pypi_stats.all_short') },
  python_major: { label: t('pypi_stats.major'), short: t('pypi_stats.major_short') },
  python_minor: { label: t('pypi_stats.minor'), short: t('pypi_stats.minor_short') },
  system: { label: t('pypi_stats.system'), short: t('pypi_stats.system_short') },
}))
const view = shallowRef<Series>('overall')
const days = shallowRef<(typeof statsPeriods)[number]>(30)
const category = shallowRef<string>()
const showDaily = shallowRef(false)
const request = computed(() => requests[view.value])

function selectSeries(series: Series) {
  if (view.value !== series) category.value = undefined
  view.value = series
  if (request.value.status.value === 'idle') request.value.execute()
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
  selected.value?.daily.map(({ date, downloads }) => ({
    date,
    label: dateFormat.value.format(new Date(date)),
    count: downloads === null ? t('pypi_stats.missing') : n(downloads),
    downloads,
  })),
)

function categoryName(value: string) {
  if (view.value === 'overall') return t('pypi_stats.overall')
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
          {{ option.short }}
        </button>
      </div>
      <div class="segments text-xs" role="group" :aria-label="t('pypi_stats.period')">
        <button
          v-for="period in statsPeriods"
          :key="period"
          type="button"
          :aria-pressed="days === period"
          @click="days = period"
        >
          {{ t('pypi_stats.days', { days: n(period) }) }}
        </button>
      </div>
    </div>
    <div
      v-if="request.status.value === 'error'"
      role="status"
      class="flex flex-wrap items-center gap-2"
    >
      {{ t('pypi_stats.unavailable') }}
      <ButtonBase size="sm" class="min-h-11 sm:min-h-8" @click="request.execute()">{{
        t('common.retry')
      }}</ButtonBase>
    </div>
    <template v-else>
      <p v-if="history && !selected" role="status">{{ t('pypi_stats.empty') }}</p>
      <template v-else>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3
            v-if="selected"
            class="summary flex flex-wrap items-baseline gap-x-2"
            aria-live="polite"
          >
            <span class="font-medium tracking-tight">{{ categoryName(selected.category) }}</span>
            <span class="text-fg-muted text-sm">{{
              t('pypi_stats.total', { count: n(selected.total) }, selected.total)
            }}</span>
          </h3>
          <p v-else class="summary text-fg-muted" role="status">{{ t('common.loading') }}…</p>
          <div class="segments" role="group" :aria-label="t('pypi_stats.display')">
            <button type="button" :aria-pressed="!showDaily" @click="showDaily = false">
              <span class="i-lucide:chart-no-axes-column w-4 h-4" aria-hidden="true" />
              {{ t('pypi_stats.chart') }}
            </button>
            <button type="button" :aria-pressed="showDaily" @click="showDaily = true">
              <span class="i-lucide:table w-4 h-4" aria-hidden="true" />
              {{ t('pypi_stats.table') }}
            </button>
          </div>
        </div>
        <div v-if="!selected || !points" aria-hidden="true" class="canvas bg-bg-subtle" />
        <div v-else-if="showDaily" class="canvas flex flex-col">
          <div aria-hidden="true" class="head flex justify-between">
            <span>{{ t('pypi_stats.date') }}</span>
            <span>{{ t('pypi_stats.downloads') }}</span>
          </div>
          <PypiStatsScroll
            :key="days"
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
                  v-for="point in points.toReversed()"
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
        <PypiStatsChart
          v-else
          :key="days"
          class="canvas"
          :label="categoryName(selected.category)"
          :points
          :peak="selected.peak"
        />
        <p v-if="selected && selected.reported < days" role="status" class="text-xs text-fg-muted">
          {{ t('pypi_stats.partial', { count: n(selected.reported), days: n(days) }) }}
        </p>
        <div v-if="view !== 'overall'" class="breakdown">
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
                >{{ n(row.total) }}
                <span class="sr-only">{{ t('pypi_stats.downloads') }}</span></span
              >
            </button>
          </PypiStatsScroll>
        </div>
      </template>
      <PypiStatsRefresh v-if="history" class="text-xs text-fg-muted" :stats="history" />
      <div v-else aria-hidden="true" class="h-4" />
    </template>
  </div>
</template>

<style scoped>
.trends {
  --inset: clamp(0.25rem, 2cqi, 0.75rem);
  margin-block-start: 1rem;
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
  min-inline-size: 1.5rem;
  min-block-size: 3.25rem;
  border-block-end: 2px solid transparent;
  color: var(--fg-muted);
  padding-inline: 0.125rem;
}

.tabs [aria-pressed='true'] {
  color: var(--accent);
  border-color: currentColor;
}

.segments {
  display: flex;
  gap: 0.1875rem;
  padding: 0.1875rem;
  border: 1px solid var(--border);
  border-radius: 0.4375rem;
}

.segments button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  min-block-size: 1.875rem;
  padding-inline: 0.5625rem;
  border-radius: 0.25rem;
  color: var(--fg-muted);
}

.filters .segments button {
  padding-inline: 0.375rem;
  white-space: nowrap;
}

.segments [aria-pressed='true'] {
  color: var(--fg);
  background: var(--bg-elevated);
}

.segments [aria-pressed='true'] span,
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

button:active {
  background: var(--bg-muted);
}

@media (hover: hover) and (pointer: fine) {
  .tabs button:hover,
  .segments button:hover {
    color: var(--accent);
  }

  .row[aria-pressed='false']:hover,
  tbody tr:hover {
    background: var(--bg-subtle);
  }
}

@media (pointer: coarse) {
  .segments button {
    min-block-size: 2.75rem;
    min-inline-size: 2.75rem;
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
  .segments,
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
