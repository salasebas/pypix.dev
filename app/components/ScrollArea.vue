<script setup lang="ts">
/**
 * Scrolls its content natively and draws the scrollbar over it, so the content keeps its width.
 * Attributes apply to the scrolling element.
 */
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from '@ui-sdk/vue/scroll-area'

defineOptions({ inheritAttrs: false })

const viewport = useTemplateRef('viewport')
defineExpose({
  viewport: computed(() => {
    const element: unknown = viewport.value?.$el
    return element instanceof HTMLElement ? element : undefined
  }),
})
</script>

<template>
  <ScrollArea type="auto" class="relative">
    <ScrollAreaViewport ref="viewport" class="overscroll-contain" v-bind="$attrs">
      <ScrollAreaContent>
        <slot />
      </ScrollAreaContent>
    </ScrollAreaViewport>
    <ScrollAreaScrollbar class="scrollbar">
      <ScrollAreaThumb class="thumb" />
    </ScrollAreaScrollbar>
  </ScrollArea>
</template>

<style scoped>
.scrollbar {
  inline-size: 0.625rem;
  padding: 2px;
}

.scrollbar:not([data-visible]) {
  visibility: hidden;
}

.thumb {
  border-radius: 999px;
  background: var(--fg-subtle);
  opacity: 0.5;
}

.thumb[data-dragging] {
  opacity: 0.9;
}

@media (hover: hover) and (pointer: fine) {
  .thumb:hover {
    opacity: 0.9;
  }
}
</style>
