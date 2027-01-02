<script setup lang="ts">
import type { ChartZoom } from '~/composables/useChartZoom'

const props = defineProps<{
  label: string
  points: { date: string; label: string; count: string; downloads: number | null }[]
  zoom: ChartZoom
}>()

const inspecting = shallowRef(false)
const anchor = shallowRef<number>()
const visible = computed(() =>
  props.points.slice(props.zoom.visible.start, props.zoom.visible.end + 1),
)
const hasData = computed(() => visible.value.some(point => point.downloads !== null))
const peak = computed(() => Math.max(0, ...visible.value.map(point => point.downloads ?? 0)))
const index = computed(() => props.zoom.focused - props.zoom.visible.start)
const selection = computed(() => {
  if (anchor.value === undefined || anchor.value === props.zoom.focused) return
  return {
    start: Math.min(anchor.value, props.zoom.focused),
    end: Math.max(anchor.value, props.zoom.focused),
  }
})
const readout = computed(() => {
  if (selection.value) {
    const { start, end } = selection.value
    return `${props.points[start]?.label} – ${props.points[end]?.label}`
  }
  const point = props.points[props.zoom.focused]
  return point && `${point.label} · ${point.count}`
})

function isHighlighted(visibleIndex: number) {
  const position = visibleIndex + props.zoom.visible.start
  if (!selection.value) return inspecting.value && position === props.zoom.focused
  return position >= selection.value.start && position <= selection.value.end
}

function inspectColumn(event: PointerEvent) {
  const slider = event.currentTarget
  if (!(slider instanceof HTMLInputElement)) return
  const { left, width } = slider.getBoundingClientRect()
  const column = Math.floor(((event.clientX - left) / width) * visible.value.length)
  props.zoom.focused =
    props.zoom.visible.start + Math.max(0, Math.min(column, visible.value.length - 1))
  inspecting.value = true
  if (event.type === 'pointerdown') {
    slider.focus({ preventScroll: true })
    slider.setPointerCapture(event.pointerId)
    if (event.pointerType !== 'touch' && event.button === 0) anchor.value = props.zoom.focused
  }
}

function finishDrag() {
  if (selection.value) props.zoom.select(selection.value.start, selection.value.end)
  anchor.value = undefined
}

function inspectValue(event: Event) {
  if (event.target instanceof HTMLInputElement) {
    props.zoom.focused = event.target.valueAsNumber
    inspecting.value = true
  }
}

function handleKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === '+' || event.key === '=') props.zoom.zoomIn()
  else if (event.key === '-') props.zoom.zoomOut()
  else if (event.key === '0') props.zoom.reset()
  else if (event.key === 'Escape') {
    anchor.value = undefined
    inspecting.value = false
    return
  } else return
  event.preventDefault()
}
</script>

<template>
  <figure class="flex flex-col gap-1.5 text-xs text-fg-muted" dir="ltr">
    <div class="readout relative flex items-center h-7" :class="{ inspecting }">
      <span class="summary">{{
        hasData ? $t('pypi_stats.peak', { count: $n(peak) }) : $t('pypi_stats.missing')
      }}</span>
      <span class="summary hint ms-auto">{{ $t('chart_tools.hint') }}</span>
      <output
        aria-hidden="true"
        class="absolute rounded-md bg-fg text-bg font-medium px-2 py-1 whitespace-nowrap"
        :style="{ '--position': `${((index + 0.5) / visible.length) * 100}cqi` }"
        >{{ readout }}</output
      >
    </div>
    <div
      class="bars relative flex flex-1 items-end border-y border-border"
      :class="{ inspecting }"
      :style="{ '--gap': visible.length === 180 ? 0 : `min(1.5px, ${11 / visible.length}%)` }"
    >
      <span
        v-for="(point, i) in visible"
        :key="point.date"
        aria-hidden="true"
        class="flex-1"
        :class="{ missing: point.downloads === null, current: isHighlighted(i) }"
        :style="{
          blockSize: point.downloads ? `${(100 * point.downloads) / peak}%` : undefined,
        }"
      />
      <input
        type="range"
        class="absolute inset-0 w-full h-full m-0 opacity-0 cursor-crosshair touch-pan-y"
        :min="zoom.visible.start"
        :max="zoom.visible.end"
        :value="zoom.focused"
        :aria-label="$t('pypi_stats.inspect', { name: label })"
        :aria-valuetext="readout"
        :aria-description="$t('chart_tools.hint')"
        @pointerdown.prevent="inspectColumn"
        @pointermove="inspectColumn"
        @pointerup="finishDrag"
        @pointercancel="anchor = undefined"
        @pointerleave="$event.pointerType === 'mouse' && (inspecting = false)"
        @input="inspectValue"
        @focus="inspecting = true"
        @blur="inspecting = false"
        @keydown.stop="handleKey"
      />
    </div>
    <figcaption class="flex justify-between gap-1">
      <span>{{ visible[0]?.label }}</span>
      <span>UTC</span>
      <span>{{ visible.at(-1)?.label }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.readout {
  container-type: inline-size;
}

output {
  inset-inline-start: var(--position);
  translate: clamp(calc(-1 * var(--position)), -50%, calc(100cqi - var(--position) - 100%));
}

.readout:not(.inspecting) output,
.readout.inspecting .summary {
  opacity: 0;
}

.readout:not(.inspecting) output {
  visibility: hidden;
}

.summary,
.bars span {
  transition: opacity 180ms ease;
}

output {
  transition:
    opacity 150ms ease,
    visibility 150ms;
}

@media (prefers-reduced-motion: no-preference) {
  .readout:not(.inspecting) output {
    transform: translateY(0.25rem);
  }

  output {
    transition:
      opacity 150ms ease,
      transform 150ms cubic-bezier(0.23, 1, 0.32, 1),
      visibility 150ms;
  }
}

.bars {
  padding-block-start: 0.75rem;
  background: linear-gradient(
      transparent calc(50% - 0.5px),
      var(--border-subtle) 50%,
      transparent calc(50% + 0.5px)
    )
    content-box;
}

.bars:has(:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.bars span {
  margin-inline: var(--gap);
  min-block-size: 1px;
  background: var(--accent);
}

.bars .missing {
  block-size: 4px;
  background: var(--fg-muted);
}

.bars.inspecting span:not(.current) {
  opacity: 0.53;
}

.bars .current {
  transition-duration: 0s;
  outline: 1px solid var(--accent);
}

.hint {
  display: none;
}

@container (width >= 35rem) {
  @media (hover: hover) and (pointer: fine) {
    .hint {
      display: inline;
    }
  }
}
</style>
