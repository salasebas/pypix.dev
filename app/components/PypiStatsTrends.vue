<script setup lang="ts">
import type { PypiStats, PypiStatsSeries } from '#shared/types/pypi-stats'
import { downloadTrends, statsPeriods } from '~/utils/pypi-stats'

type Series = Exclude<PypiStatsSeries, 'recent'>
const props = defineProps<{ name: string }>()
const { t, n, locale } = useI18n()
const views = computed(() => ({
  overall: t('pypi_stats.overall'),
  python_major: t('pypi_stats.major'),
  python_minor: t('pypi_stats.minor'),
  system: t('pypi_stats.system'),
}))
const view = shallowRef<Series>('overall')
const days = shallowRef<(typeof statsPeriods)[number]>(30)
const includeMirrors = shallowRef(false)
const category = shallowRef<string>()
const showDaily = shallowRef(false)
const now = Date.now()

function useSeries(series: Series) {
  return useLazyFetch<PypiStats>(`/api/pypi/stats/${encodeURIComponent(props.name)}/${series}`, {
    server: false,
    retry: 0,
  })
}

const requests = {
  overall: useSeries('overall'),
  python_major: useSeries('python_major'),
  python_minor: useSeries('python_minor'),
  system: useSeries('system'),
}
const request = computed(() => requests[view.value])
const history = computed(() => request.value.data.value)
const rows = computed(() => {
  if (!history.value || history.value.series === 'recent') return []
  return downloadTrends({
    history: history.value,
    days: days.value,
    now,
    includeMirrors: includeMirrors.value,
  })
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
  if (view.value === 'overall')
    return includeMirrors.value ? t('pypi_stats.inclusive') : t('pypi_stats.exclusive')
  if (value === 'null') return t('pypi_overview.unknown')
  if (value === 'other') return t('pypi_stats.other')
  return view.value === 'system' ? value : `Python ${value}`
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <select
        v-model="view"
        class="max-w-full"
        :aria-label="t('pypi_stats.view')"
        @change="category = undefined"
      >
        <option v-for="(label, key) in views" :key="key" :value="key">{{ label }}</option>
      </select>
      <select v-model="days" :aria-label="t('pypi_stats.period')">
        <option v-for="period in statsPeriods" :key="period" :value="period">
          {{ t('pypi_stats.days', { days: $n(period) }) }}
        </option>
      </select>
      <label
        v-if="view === 'overall'"
        class="inline-flex items-center gap-2 min-h-11 cursor-pointer"
      >
        <input v-model="includeMirrors" type="checkbox" />
        {{ t('pypi_stats.mirrors') }}
      </label>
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
    <p v-else-if="!history" role="status">{{ t('common.loading') }}…</p>
    <template v-else>
      <div class="text-xs text-fg-muted">
        <PypiStatsRefresh :stats="history" />
      </div>
      <p v-if="!selected || !points" role="status">{{ t('pypi_stats.empty') }}</p>
      <template v-else>
        <div aria-live="polite">
          <h3 class="flex flex-wrap justify-between gap-x-2 font-medium">
            <span>{{ categoryName(selected.category) }}</span>
            <span>{{ t('pypi_stats.total', { count: $n(selected.total) }, selected.total) }}</span>
          </h3>
          <p v-if="selected.reported < days" class="text-fg-muted">
            {{ t('pypi_stats.partial', { count: $n(selected.reported), days: $n(days) }) }}
          </p>
        </div>
        <figure class="text-xs text-fg-muted" dir="ltr">
          <div>{{ t('pypi_stats.peak', { count: $n(selected.peak) }) }}</div>
          <div
            aria-hidden="true"
            class="flex h-32 items-end border-y border-border"
            :style="{ gap: `${12 / days}%` }"
          >
            <div
              v-for="point in points"
              :key="point.date"
              class="flex-1"
              :class="
                point.downloads === null
                  ? 'border-t-2 border-dashed border-fg-muted'
                  : 'bg-accent min-h-px'
              "
              :style="
                point.downloads
                  ? { height: `${(100 * point.downloads) / selected.peak}%` }
                  : undefined
              "
              :title="`${point.label} · ${point.count}`"
            />
          </div>
          <figcaption class="flex justify-between gap-2">
            <span>{{ points[0]?.label }}</span>
            <span>UTC</span>
            <span>{{ points.at(-1)?.label }}</span>
          </figcaption>
        </figure>
        <div>
          <ButtonBase
            size="sm"
            class="min-h-11 sm:min-h-8"
            :aria-expanded="showDaily"
            aria-controls="daily-counts"
            @click="showDaily = !showDaily"
          >
            {{ t('pypi_stats.table') }}
          </ButtonBase>
          <div
            id="daily-counts"
            :hidden="!showDaily"
            role="region"
            :aria-label="t('pypi_stats.table')"
            tabindex="0"
            class="max-h-80 overflow-auto"
          >
            <table v-if="showDaily" class="w-full">
              <caption class="sr-only">
                {{ categoryName(selected.category) }}
              </caption>
              <thead class="sticky inset-bs-0 bg-bg">
                <tr>
                  <th scope="col" class="text-start">{{ t('pypi_stats.date') }}</th>
                  <th scope="col" class="text-end">{{ t('pypi_stats.downloads') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="point in points" :key="point.date" class="border-t border-border-subtle">
                  <th scope="row" class="text-start font-normal py-1">
                    {{ point.label }}
                  </th>
                  <td class="text-end">
                    {{ point.count }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <table v-if="view !== 'overall'" class="w-full">
          <caption class="text-start text-fg-muted">
            {{ t('pypi_stats.choose') }}
          </caption>
          <thead>
            <tr>
              <th scope="col" class="text-start">{{ views[view] }}</th>
              <th scope="col" class="text-end px-2">{{ t('pypi_stats.coverage') }}</th>
              <th scope="col" class="text-end">{{ t('pypi_stats.downloads') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.category" class="border-t border-border-subtle">
              <th scope="row" class="text-start font-normal">
                <label class="flex items-center min-h-11 gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="stats-category"
                    :checked="selected.category === row.category"
                    @change="category = row.category"
                  />
                  {{ categoryName(row.category) }}
                </label>
              </th>
              <td class="text-end px-2 text-fg-muted whitespace-nowrap">
                {{ $n(row.reported) }}/{{ $n(days) }}
              </td>
              <td class="text-end whitespace-nowrap">{{ $n(row.total) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>
  </div>
</template>

<style scoped>
select {
  min-block-size: 2.75rem;
  padding-inline: 0.5rem;
  border: 1px solid var(--border-hover);
  border-radius: 0.375rem;
  color: var(--fg);
  background-color: var(--bg);
  font-size: 1rem;
}

input {
  accent-color: var(--accent);
}

select:active,
label:active {
  color: var(--accent);
}

@media (hover: hover) and (pointer: fine) {
  select:hover,
  label:hover {
    color: var(--accent);
  }
}
</style>
