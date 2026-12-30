<script setup lang="ts">
const props = defineProps<{
  label: string
  peak: number
  points: { date: string; label: string; count: string; downloads: number | null }[]
}>()

const index = shallowRef(props.points.length - 1)
const inspecting = shallowRef(false)
const readout = computed(() => {
  const point = props.points[index.value]
  return point && `${point.label} · ${point.count}`
})

function inspectColumn(event: PointerEvent) {
  const slider = event.currentTarget
  if (!(slider instanceof HTMLInputElement)) return
  if (event.type === 'pointerdown') {
    slider.focus({ preventScroll: true })
    slider.setPointerCapture(event.pointerId)
  }
  const { left, width } = slider.getBoundingClientRect()
  const column = Math.floor(((event.clientX - left) / width) * props.points.length)
  index.value = Math.max(0, Math.min(column, props.points.length - 1))
  inspecting.value = true
}

function inspectValue(event: Event) {
  if (event.target instanceof HTMLInputElement) {
    index.value = event.target.valueAsNumber
    inspecting.value = true
  }
}
</script>

<template>
  <figure class="flex flex-col gap-1.5 text-xs text-fg-muted" dir="ltr">
    <div class="readout flex items-center h-7">
      <output
        v-if="inspecting"
        aria-hidden="true"
        class="relative rounded-md bg-fg text-bg font-medium px-2 py-1"
        :style="{ '--position': `${((index + 0.5) / points.length) * 100}cqi` }"
        >{{ readout }}</output
      >
      <span v-else>{{ $t('pypi_stats.peak', { count: $n(peak) }) }}</span>
    </div>
    <div
      class="bars relative flex flex-1 items-end border-y border-border"
      :class="{ inspecting }"
      :style="{ '--gap': points.length === 180 ? 0 : `min(1.5px, ${11 / points.length}%)` }"
    >
      <span
        v-for="(point, i) in points"
        :key="point.date"
        aria-hidden="true"
        class="flex-1"
        :class="{ missing: point.downloads === null, current: inspecting && index === i }"
        :style="{
          blockSize: point.downloads ? `${(100 * point.downloads) / peak}%` : undefined,
        }"
      />
      <input
        type="range"
        class="absolute inset-0 w-full h-full m-0 opacity-0 cursor-crosshair touch-pan-y"
        min="0"
        :max="points.length - 1"
        :value="index"
        :aria-label="$t('pypi_stats.inspect', { name: label })"
        :aria-valuetext="readout"
        @pointerdown.prevent="inspectColumn"
        @pointermove="inspectColumn"
        @pointerleave="$event.pointerType === 'mouse' && (inspecting = false)"
        @input="inspectValue"
        @focus="inspecting = true"
        @blur="inspecting = false"
        @keydown.stop
        @keydown.esc="inspecting = false"
      />
    </div>
    <figcaption class="flex justify-between gap-1">
      <span>{{ points[0]?.label }}</span>
      <span>UTC</span>
      <span>{{ points.at(-1)?.label }}</span>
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

.bars {
  background: linear-gradient(
    transparent calc(50% - 0.5px),
    var(--border-subtle) 50%,
    transparent calc(50% + 0.5px)
  );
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

.inspecting span:not(.current) {
  opacity: 0.53;
}

.current {
  outline: 1px solid var(--accent);
}
</style>
