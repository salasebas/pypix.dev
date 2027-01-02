<script setup lang="ts">
import { CollapsibleTrigger } from '@ui-sdk/vue/collapsible'

/**
 * A button that shows and hides a panel. The panel content mounts the first time it opens.
 */
const props = withDefaults(
  defineProps<{
    title?: string
    /** Wraps the button in a heading of this level. */
    headingLevel?: 2 | 3 | 4
    /** @default "md" */
    size?: 'sm' | 'md'
    /** Animates the change from placeholder to loaded content when this turns false. */
    loading?: boolean
  }>(),
  { size: 'md' },
)
defineSlots<{
  /** Panel content */
  default: () => unknown
  /** Button label. Falls back to `title`. */
  title?: () => unknown
  /** Controls next to the button */
  actions?: () => unknown
}>()

const open = defineModel<boolean>('open', { default: false })

const heading = computed(() => (props.headingLevel ? `h${props.headingLevel}` : 'div'))
</script>

<template>
  <CollapsiblePanel v-model:open="open" class="disclosure" :loading>
    <template #trigger>
      <div class="flex items-center">
        <component :is="heading" class="flex-1 min-w-0">
          <CollapsibleTrigger
            class="trigger flex items-center gap-2 w-full text-start text-fg-muted cursor-pointer"
            :class="size === 'sm' ? 'min-h-8 text-xs font-medium' : 'min-h-11 text-sm'"
          >
            <span class="rtl-flip shrink-0" aria-hidden="true">
              <span class="chevron block size-[1em] i-lucide:chevron-right" />
            </span>
            <slot name="title">{{ title }}</slot>
          </CollapsibleTrigger>
        </component>
        <slot name="actions" />
      </div>
    </template>
    <slot />
  </CollapsiblePanel>
</template>

<style scoped>
.trigger {
  touch-action: manipulation;
}

.trigger:active {
  color: var(--fg);
}

@media (hover: hover) and (pointer: fine) {
  .trigger:hover {
    color: var(--fg);
  }
}

.trigger[data-open] .chevron {
  rotate: 90deg;
}

@media (prefers-reduced-motion: no-preference) {
  .chevron {
    transition: rotate 250ms cubic-bezier(0.22, 1, 0.36, 1);
  }
}
</style>
