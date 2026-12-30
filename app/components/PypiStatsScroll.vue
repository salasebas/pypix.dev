<script setup lang="ts">
const viewport = useTemplateRef('viewport')
const content = useTemplateRef('content')
const { arrivedState, measure } = useScroll(viewport)
useResizeObserver([viewport, content], measure)
</script>

<template>
  <div
    ref="viewport"
    class="scroll"
    :class="{ 'fade-top': !arrivedState.top, 'fade-bottom': !arrivedState.bottom }"
  >
    <div ref="content">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.scroll {
  min-block-size: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 14px;
  scrollbar-width: thin;
}

.fade-top {
  --top: 12px;
}

.fade-bottom {
  --bottom: 12px;
}

.fade-top,
.fade-bottom {
  mask-image: linear-gradient(
    transparent,
    black var(--top, 0px),
    black calc(100% - var(--bottom, 0px)),
    transparent
  );
}

.scroll:focus-visible {
  outline-offset: -2px !important;
}
</style>
