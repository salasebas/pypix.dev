<script setup lang="ts">
import type { ChartZoom } from '~/composables/useChartZoom'
import type { DownloadPoint } from '#shared/utils/pypi-stats'

const props = defineProps<{ label: string; points: DownloadPoint[]; zoom: ChartZoom }>()
const { locale } = useI18n()
const compact = useCompactNumberFormatter()

const days = computed(() =>
  props.points.slice(props.zoom.visible.start, props.zoom.visible.end + 1),
)
const offset = computed(() => (new Date(days.value[0]?.date ?? 0).getUTCDay() + 6) % 7)
const weeks = computed(() => Math.ceil((offset.value + days.value.length) / 7))
const weekdays = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' })
  return [1, 3, 5].map(day => ({ row: day, label: format.format(Date.UTC(2024, 0, day)) }))
})
const months = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { month: 'short', timeZone: 'UTC' })
  return days.value.flatMap(({ date }, i) =>
    date.endsWith('-01')
      ? {
          date,
          column: column(i) + 1,
          label: format.format(new Date(date)),
        }
      : [],
  )
})

function locate(x: number, y: number) {
  const row = Math.max(0, Math.min(Math.floor(y * 7), 6))
  return Math.floor(x * weeks.value) * 7 + row - offset.value
}

function column(index: number) {
  return Math.floor((offset.value + index) / 7)
}

function center(index: number) {
  return (column(index) + 0.5) / weeks.value
}

function level({ downloads }: DownloadPoint, peak: number) {
  return downloads === null ? undefined : Math.ceil((4 * downloads) / (peak || 1))
}
</script>

<template>
  <PypiStatsInspector
    class="heatmap"
    :style="{ '--weeks': weeks }"
    :label
    :points
    :zoom
    :locate
    :center
    :column-days="7"
  >
    <template #default="{ visible, peak, isHighlighted }">
      <div aria-hidden="true" class="days weekdays">
        <span v-for="day in weekdays" :key="day.row" :style="{ gridRow: day.row }">{{
          day.label
        }}</span>
      </div>
      <div aria-hidden="true" class="months">
        <span v-for="month in months" :key="month.date" :style="{ gridColumnStart: month.column }">
          {{ month.label }}
        </span>
      </div>
      <div aria-hidden="true" class="days cells">
        <span
          v-for="(point, i) in visible"
          :key="point.date"
          class="cell"
          :class="{ incomplete: point.incomplete, current: isHighlighted(i) }"
          :data-level="level(point, peak)"
          :style="i === 0 ? { gridRowStart: offset + 1 } : undefined"
        />
      </div>
    </template>
    <template #caption="{ visible, peak }">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span>{{ visible[0]?.label }} – {{ visible.at(-1)?.label }} UTC</span>
        <ul class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <li><span class="cell" data-level="0" />{{ $t('pypi_stats.zero') }}</li>
          <li v-if="peak">
            <span class="sr-only">{{ $t('pypi_stats.scale', { peak: $n(peak) }) }}</span>
            <span aria-hidden="true" class="flex items-center gap-1">
              1
              <span v-for="i in 4" :key="i" class="cell" :data-level="i" />
              {{ compact.format(peak) }}
            </span>
          </li>
          <li><span class="cell" />{{ $t('pypi_stats.missing') }}</li>
          <li><span class="cell incomplete" />{{ $t('pypi_stats.incomplete') }}</li>
        </ul>
      </div>
    </template>
  </PypiStatsInspector>
</template>

<style scoped>
.heatmap {
  --plot-start: 2.5rem;
  --plot-max: calc(var(--weeks) * 2rem);
}

.heatmap :deep(.plot) {
  --gap: clamp(1px, 0.4cqi, 3px);
  inline-size: min(100% - var(--plot-start), var(--plot-max));
  margin-block-start: 1.25rem;
  margin-inline-start: var(--plot-start);
}

.days {
  display: grid;
  grid-template-rows: repeat(7, minmax(0, 1fr));
  block-size: 100%;
}

.cells {
  grid-auto-flow: column;
  grid-template-columns: repeat(var(--weeks), minmax(0, 1fr));
}

.weekdays {
  position: absolute;
  inset-block: 0;
  inset-inline-end: calc(100% + 0.5rem);
  align-items: center;
  line-height: 1;
  white-space: nowrap;
}

.months {
  position: absolute;
  inset-inline: 0;
  inset-block-end: calc(100% + 0.375rem);
  display: grid;
  grid-template-columns: repeat(var(--weeks), minmax(0, 1fr));
  line-height: 1;
}

.months span {
  inline-size: 0;
  white-space: nowrap;
}

.cell {
  --fill: repeating-linear-gradient(135deg, var(--fg-subtle) 0 1px, transparent 1px 4px);
  forced-color-adjust: none;
  border: 1px solid var(--border-hover);
  border-radius: 2px;
  background: var(--fill);
}

.cells .cell {
  margin: calc(var(--gap) / 2);
}

.cell[data-level] {
  --fill: var(--bg);
}

.cell[data-level]:not([data-level='0']) {
  --fill: color-mix(in oklab, var(--accent) var(--strength), var(--bg));
  border-color: transparent;
}

.cell[data-level='1'] {
  --strength: 28%;
}

.cell[data-level='2'] {
  --strength: 50%;
}

.cell[data-level='3'] {
  --strength: 74%;
}

.cell[data-level='4'] {
  --strength: 100%;
}

.cell.incomplete {
  border: 1px dashed var(--fg);
}

.cell.incomplete:not([data-level]) {
  --fill: transparent;
}

.cell.current {
  outline: 2px solid var(--fg);
}

li {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

li .cell {
  flex: none;
  inline-size: 0.75rem;
  block-size: 0.75rem;
}
</style>
