const paused = new WeakMap<HTMLElement, { count: number; value: string }>()

/** Stops the browser from scrolling to compensate for resized content. Returns a function that resumes it. */
export function pauseScrollAnchoring(scroller: HTMLElement) {
  const state = paused.get(scroller) ?? { count: 0, value: scroller.style.overflowAnchor }
  paused.set(scroller, state)
  state.count++
  scroller.style.overflowAnchor = 'none'

  let active = true
  return () => {
    if (!active) return
    active = false
    if (--state.count) return
    scroller.style.overflowAnchor = state.value
    paused.delete(scroller)
  }
}

export function getScrollers(element: HTMLElement) {
  const scrollers = [document.documentElement, document.body]
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent !== document.body && /auto|scroll/.test(getComputedStyle(parent).overflowY)) {
      scrollers.push(parent)
    }
  }
  return scrollers
}

/** Where a scroller stops showing content, counting the room it still has to grow. */
export function getVisibleBottom(scroller: HTMLElement) {
  if (scroller === document.documentElement || scroller === document.body) return window.innerHeight
  const { top, bottom } = scroller.getBoundingClientRect()
  return Math.max(bottom, top + (Number.parseFloat(getComputedStyle(scroller).maxHeight) || 0))
}
