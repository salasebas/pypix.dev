<script setup lang="ts">
/**
 * A button that opens a small panel for content a menu can't hold, such as fields or a tree.
 * Spread the `trigger` slot's `props` on the button.
 */
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/vue/popover'

withDefaults(
  defineProps<{
    /** Names the panel. */
    label: string
    /** @default "start" */
    align?: 'start' | 'center' | 'end'
    /** Selector of the element to focus on open. */
    initialFocus?: string
  }>(),
  { align: 'start' },
)
defineOptions({ inheritAttrs: false })
defineSlots<{
  trigger: (scope: { props: Record<string, unknown>; open: boolean }) => unknown
  default: () => unknown
}>()

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger>
      <template #render="{ props }"><slot name="trigger" :props :open /></template>
    </PopoverTrigger>
    <PopoverContent
      class="popup"
      :align
      :side-offset="4"
      :collision-padding="8"
      :initial-focus="initialFocus"
      :aria-label="label"
      v-bind="$attrs"
    >
      <slot />
    </PopoverContent>
  </Popover>
</template>
