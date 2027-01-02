<script setup lang="ts">
/**
 * Animates its content open and closed. The content mounts the first time it opens.
 * Put a `CollapsibleTrigger` in the `trigger` slot, or control `open` from a button elsewhere.
 */
import { Collapsible, CollapsiblePanel as Panel } from '@ui-sdk/vue/collapsible'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  /** Animates the change from placeholder to loaded content when this turns false. */
  loading?: boolean
  /** Drops the content once closed. Use it for long lists and menus. */
  unmountOnClose?: boolean
}>()
const emit = defineEmits<{
  /** The opening animation ended, or the panel unmounted before it could. */
  opened: []
}>()
defineSlots<{ default: () => unknown; trigger?: () => unknown }>()

const keepMounted = shallowRef(open.value && !props.unmountOnClose)
const isMoving = shallowRef(false)
const root = useTemplateRef('root')
let resume: (() => void) | undefined
let isOpening = false
let placeholderHeight: number | undefined
let resizing: Animation | undefined

function getRoot() {
  const element: unknown = root.value?.$el
  return element instanceof HTMLElement ? element : undefined
}

function getPanel() {
  return getRoot()?.querySelector<HTMLElement>(':scope > [data-slot="collapsible-panel"]')
}

function prepare(element: HTMLElement) {
  resizing?.cancel()
  resume?.()
  const scrollers = getScrollers(element)
  const releases = scrollers.map(pauseScrollAnchoring)
  isMoving.value = true
  resume = () => {
    resume = undefined
    isMoving.value = false
    for (const release of releases) release()
  }
  const bottom = Math.min(...scrollers.map(getVisibleBottom))
  const panel = getPanel()
  const top =
    panel && !panel.hidden
      ? panel.getBoundingClientRect().top
      : element.getBoundingClientRect().bottom
  const visibleHeight = Math.max(0, bottom - top)
  element.style.setProperty('--visible-height', `${visibleHeight}px`)
  return visibleHeight
}

watch(open, isOpen => {
  isOpening = isOpen
  placeholderHeight = undefined
  if (isOpen && !props.unmountOnClose) keepMounted.value = true
  const element = getRoot()
  if (!element) return
  prepare(element)
  if (isOpen) return

  // Measuring the closed panel must not shorten the page, or the browser clamps its scroll position.
  element.style.minBlockSize = `${element.offsetHeight}px`
  requestAnimationFrame(() => {
    element.style.minBlockSize = ''
  })
})

watch(
  () => props.loading,
  () => {
    const panel = getPanel()
    if (!panel || !open.value) return
    if (isOpening) {
      placeholderHeight = Number.parseFloat(
        panel.style.getPropertyValue('--collapsible-panel-height'),
      )
      return
    }
    const height = panel.offsetHeight
    requestAnimationFrame(() => resizeFrom(height))
  },
)

async function resizeFrom(height: number) {
  const element = getRoot()
  const panel = getPanel()
  if (!element || !panel || !open.value || panel.getBoundingClientRect().bottom <= 0) return
  const target = Math.min(panel.offsetHeight, prepare(element))
  const release = resume
  if (height < target && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    resizing = panel.animate(
      { height: [`${height}px`, `${target}px`] },
      { duration: 250, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
    await resizing.finished.catch(() => {})
  }
  if (resume === release) release?.()
}

function complete(isOpen: boolean) {
  isOpening = false
  resume?.()
  if (!isOpen) return
  emit('opened')
  if (placeholderHeight !== undefined) resizeFrom(placeholderHeight)
  placeholderHeight = undefined
}

onBeforeUnmount(() => {
  resizing?.cancel()
  resume?.()
  if (isOpening) emit('opened')
})
</script>

<template>
  <Collapsible ref="root" v-model:open="open" @open-change-complete="complete">
    <slot name="trigger" />
    <Panel class="panel" :class="{ moving: isMoving }" :keep-mounted>
      <slot />
    </Panel>
  </Collapsible>
</template>

<style scoped>
.panel {
  display: flow-root;
  block-size: min(var(--collapsible-panel-height), var(--visible-height, 100vh));
}

.panel[hidden] {
  display: none;
}

.moving {
  overflow: clip;
}

.panel[data-starting-style],
.panel[data-ending-style] {
  block-size: 0;
}

@media (prefers-reduced-motion: no-preference) {
  .panel {
    transition: block-size 250ms cubic-bezier(0.22, 1, 0.36, 1);
  }
}
</style>
