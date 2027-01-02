import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useChartZoom } from '~/composables/useChartZoom'

describe('useChartZoom', () => {
  it('zooms around the inspected point and returns to the full series', () => {
    const zoom = useChartZoom(30)
    zoom.focused = 10
    zoom.zoomIn()
    expect(zoom.visible.end - zoom.visible.start + 1).toBe(15)
    expect(zoom.focused).toBe(10)
    zoom.zoomOut()
    expect(zoom.visible).toEqual({ start: 0, end: 29 })
    expect(zoom.isZoomed).toBe(false)
  })

  it('accepts a backwards drag and moves the inspected point into the range', () => {
    const zoom = useChartZoom(30)
    zoom.select(12, 5)
    expect(zoom.visible).toEqual({ start: 5, end: 12 })
    expect(zoom.focused).toBe(12)
  })

  it('never shows fewer than two points, even at the last one', () => {
    const zoom = useChartZoom(7)
    zoom.select(6, 6)
    expect(zoom.visible).toEqual({ start: 5, end: 6 })
    expect(zoom.canZoomIn).toBe(false)
  })

  it('treats a selection of the whole series as no zoom', () => {
    const zoom = useChartZoom(7)
    zoom.select(0, 6)
    expect(zoom.isZoomed).toBe(false)
  })

  it('drops the range when the series length changes', () => {
    const length = ref(90)
    const zoom = useChartZoom(length)
    zoom.select(60, 80)
    length.value = 7
    expect(zoom.visible).toEqual({ start: 0, end: 6 })
  })
})
