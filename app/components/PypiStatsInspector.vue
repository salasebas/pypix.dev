<script setup lang="ts">
import type { ChartZoom } from '~/composables/useChartZoom'
import type { DownloadPoint } from '#shared/utils/pypi-stats'

const props = withDefaults(
  defineProps<{
    label: string
    points: DownloadPoint[]
    zoom: ChartZoom
    /** Days moved by the left and right arrow keys */
    columnDays?: number
    /** Maps a pointer position, as fractions of the plot, to an index in the visible range */
    locate: (x: number, y: number) => number
    /** Horizontal center of a visible day, as a fraction of the plot */
    center: (visibleIndex: number) => number
  }>(),
  { columnDays: 1 },
)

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

function focusVisible(visibleIndex: number) {
  const last = visible.value.length - 1
  props.zoom.focused = props.zoom.visible.start + Math.max(0, Math.min(visibleIndex, last))
  inspecting.value = true
}

function isHighlighted(visibleIndex: number) {
  const position = visibleIndex + props.zoom.visible.start
  if (!selection.value) return inspecting.value && position === props.zoom.focused
  return position >= selection.value.start && position <= selection.value.end
}

function inspectPointer(event: PointerEvent) {
  const slider = event.currentTarget
  if (!(slider instanceof HTMLInputElement)) return
  const { left, top, width, height } = slider.getBoundingClientRect()
  focusVisible(props.locate((event.clientX - left) / width, (event.clientY - top) / height))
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

function moveByDay(key: string) {
  if (props.columnDays === 1) return false
  const step = {
    ArrowLeft: -props.columnDays,
    ArrowRight: props.columnDays,
    ArrowUp: -1,
    ArrowDown: 1,
  }[key]
  if (!step) return false
  const target = index.value + step
  if (visible.value[target]) focusVisible(target)
  return true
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
  } else if (!moveByDay(event.key)) return
  event.preventDefault()
}
</script>

<template>
  <figure class="flex flex-col gap-1.5 text-xs text-fg-muted" dir="ltr">
    <div class="readout relative flex items-center h-7" :class="{ inspecting }">
      <span v-if="hasData" class="summary">{{ $t('pypi_stats.peak', { count: $n(peak) }) }}</span>
      <span class="summary hint ms-auto">{{ $t('chart_tools.hint') }}</span>
      <output
        aria-hidden="true"
        class="absolute rounded-md bg-fg text-bg font-medium px-2 py-1 whitespace-nowrap"
        :style="{ '--center': center(index) }"
        >{{ readout }}</output
      >
    </div>
    <div class="plot relative flex-1 min-h-0">
      <slot :visible :peak :inspecting :is-highlighted="isHighlighted" />
      <input
        type="range"
        class="absolute inset-0 w-full h-full m-0 opacity-0 cursor-crosshair touch-pan-y"
        :min="zoom.visible.start"
        :max="zoom.visible.end"
        :value="zoom.focused"
        :aria-label="$t('pypi_stats.inspect', { name: label })"
        :aria-valuetext="readout"
        :aria-description="$t('chart_tools.hint')"
        @pointerdown.prevent="inspectPointer"
        @pointermove="inspectPointer"
        @pointerup="finishDrag"
        @pointercancel="anchor = undefined"
        @pointerleave="$event.pointerType === 'mouse' && (inspecting = false)"
        @input="inspectValue"
        @focus="inspecting = true"
        @blur="inspecting = false"
        @keydown.stop="handleKey"
      />
    </div>
    <figcaption><slot name="caption" :visible :peak /></figcaption>
  </figure>
</template>

<style scoped>
.readout {
  container-type: inline-size;
}

output {
  --position: calc(
    var(--plot-start, 0px) + var(--center) *
      min(100cqi - var(--plot-start, 0px), var(--plot-max, 100cqi))
  );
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

.summary {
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

.plot:has(:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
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
