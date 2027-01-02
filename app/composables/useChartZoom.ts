import { computed, reactive, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

const MIN_POINTS = 2

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/**
 * Zoom state for a chart with `length` evenly spaced points.
 * All indexes refer to the full series and ranges include both ends.
 */
export function useChartZoom(length: MaybeRefOrGetter<number>) {
  const total = computed(() => toValue(length))
  const range = shallowRef<{ start: number; end: number }>()
  const cursor = shallowRef<number>()

  const visible = computed(() => range.value ?? { start: 0, end: Math.max(0, total.value - 1) })
  const size = computed(() => visible.value.end - visible.value.start + 1)
  const canZoomIn = computed(() => size.value > MIN_POINTS)
  const isZoomed = computed(() => range.value !== undefined)
  const focused = computed({
    get: () => {
      const { start, end } = visible.value
      return clamp(cursor.value ?? end, start, end)
    },
    set: index => {
      cursor.value = index
    },
  })

  function select(from: number, to: number) {
    const span = clamp(Math.abs(to - from) + 1, Math.min(MIN_POINTS, total.value), total.value)
    const start = clamp(Math.min(from, to), 0, total.value - span)
    range.value = span === total.value ? undefined : { start, end: start + span - 1 }
  }

  function resize(span: number) {
    const ratio = size.value > 1 ? (focused.value - visible.value.start) / (size.value - 1) : 0
    const start = clamp(
      Math.round(focused.value - ratio * (span - 1)),
      0,
      Math.max(0, total.value - span),
    )
    select(start, start + span - 1)
  }

  function zoomIn() {
    if (canZoomIn.value) resize(Math.max(MIN_POINTS, Math.ceil(size.value / 2)))
  }

  function zoomOut() {
    if (isZoomed.value) resize(Math.min(total.value, size.value * 2))
  }

  function reset() {
    range.value = undefined
  }

  watch(
    total,
    () => {
      reset()
      cursor.value = undefined
    },
    { flush: 'sync' },
  )

  return reactive({
    visible,
    focused,
    canZoomIn,
    isZoomed,
    select,
    zoomIn,
    zoomOut,
    reset,
  })
}

export type ChartZoom = ReturnType<typeof useChartZoom>
