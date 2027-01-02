<script setup lang="ts">
import type { ChartZoom } from '~/composables/useChartZoom'
import type { DownloadPoint } from '#shared/utils/pypi-stats'

const props = defineProps<{ label: string; points: DownloadPoint[]; zoom: ChartZoom }>()

const length = computed(() => props.zoom.visible.end - props.zoom.visible.start + 1)

function locate(x: number) {
  return Math.floor(x * length.value)
}

function center(index: number) {
  return (index + 0.5) / length.value
}
</script>

<template>
  <PypiStatsInspector :label :points :zoom :locate :center>
    <template #default="{ visible, peak, inspecting, isHighlighted }">
      <div
        class="bars flex items-end h-full border-y border-border"
        :class="{ inspecting }"
        :style="{ '--gap': visible.length === 180 ? 0 : `min(1.5px, ${11 / visible.length}%)` }"
      >
        <span
          v-for="(point, i) in visible"
          :key="point.date"
          aria-hidden="true"
          class="flex-1"
          :class="{
            missing: point.downloads === null,
            incomplete: point.incomplete,
            current: isHighlighted(i),
          }"
          :style="{
            blockSize: point.downloads ? `${(100 * point.downloads) / peak}%` : undefined,
          }"
        />
      </div>
    </template>
    <template #caption="{ visible }">
      <div class="flex justify-between gap-1">
        <span>{{ visible[0]?.label }}</span>
        <span class="flex items-center gap-x-3">
          UTC
          <span v-if="visible.some(point => point.incomplete)" class="flex items-center gap-1">
            <span class="swatch" />{{ $t('pypi_stats.incomplete') }}
          </span>
        </span>
        <span>{{ visible.at(-1)?.label }}</span>
      </div>
    </template>
  </PypiStatsInspector>
</template>

<style scoped>
.bars {
  padding-block-start: 0.75rem;
  background: linear-gradient(
      transparent calc(50% - 0.5px),
      var(--border-subtle) 50%,
      transparent calc(50% + 0.5px)
    )
    content-box;
}

.bars span {
  margin-inline: var(--gap);
  min-block-size: 1px;
  background: var(--accent);
  transition: opacity 180ms ease;
}

.bars .missing {
  block-size: 4px;
  background: var(--fg-muted);
}

.bars .incomplete,
.swatch {
  background: repeating-linear-gradient(135deg, var(--accent) 0 2px, transparent 2px 4px);
  border-block-start: 1px solid var(--accent);
}

.bars .missing.incomplete {
  block-size: 12px;
}

.swatch {
  border: 1px solid var(--accent);
  inline-size: 0.75rem;
  block-size: 0.75rem;
}

.bars.inspecting span:not(.current) {
  opacity: 0.53;
}

.bars .current {
  transition-duration: 0s;
  outline: 1px solid var(--accent);
}
</style>
