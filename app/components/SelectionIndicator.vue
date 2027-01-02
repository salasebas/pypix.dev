<script lang="ts">
const ORIGIN_TTL_MS = 3000

let origin: { group: string | Element; rect: DOMRect; time: number } | undefined

function forgetOrigin() {
  origin = undefined
}
</script>

<script setup lang="ts">
/**
 * Marks the selected option of a group and slides over from the previously selected one.
 * Render it as a direct child of the selected option, whose parent is the group.
 * Options need `relative`, and groups using the `fill` variant need `isolate`.
 */
const props = withDefaults(
  defineProps<{
    variant?: 'fill' | 'underline'
    /** Keeps the slide going when the whole group is remounted, e.g. across pages. */
    sharedId?: string
  }>(),
  { variant: 'fill' },
)

const indicator = useTemplateRef('indicator')

function rememberOrigin(group: string | Element, event: MouseEvent) {
  const el = indicator.value
  const isPointer = event.detail > 0
  if (!el || !isPointer || el.parentElement?.contains(event.target as Node)) return
  origin = { group, rect: el.getBoundingClientRect(), time: performance.now() }
  document.addEventListener('keydown', forgetOrigin, { capture: true, once: true })
}

function slideFromOrigin(el: HTMLElement, group: string | Element) {
  if (origin?.group !== group) return
  const { rect: before, time } = origin
  origin = undefined

  if (performance.now() - time > ORIGIN_TTL_MS) return
  if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return

  const after = el.getBoundingClientRect()
  if (!before.width || !after.width) return
  el.animate(
    [
      {
        transform: `translateX(${before.left - after.left}px) scaleX(${before.width / after.width})`,
      },
      { transform: 'none' },
    ],
    { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  )
}

onBeforeUnmount(() => {
  if (!indicator.value || !props.sharedId || origin?.group !== props.sharedId) return
  origin.rect = indicator.value.getBoundingClientRect()
})

onMounted(() => {
  const el = indicator.value
  const groupElement = el?.parentElement?.parentElement
  if (!el || !groupElement) return

  const group = props.sharedId ?? groupElement
  slideFromOrigin(el, group)
  useEventListener(groupElement, 'click', event => rememberOrigin(group, event), { capture: true })
})
</script>

<template>
  <span
    ref="indicator"
    class="absolute pointer-events-none"
    :class="variant === 'fill' ? 'inset-0 -z-1 rounded-[inherit]' : 'inset-x-0 -bottom-0.5 h-0.5'"
    aria-hidden="true"
  />
</template>

<style scoped>
span {
  transform-origin: left;
}
</style>
