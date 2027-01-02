<script setup lang="ts">
/**
 * A button that opens a list of actions, links or toggles.
 * Spread the `trigger` slot's `props` on the button, and fill the menu with `MenuItem`.
 */
import { Menu, MenuContent, MenuTrigger } from '@ui-sdk/vue/menu'

withDefaults(
  defineProps<{
    /** Names the menu when its button has no text. */
    label?: string
    /** @default "start" */
    align?: 'start' | 'center' | 'end'
  }>(),
  { align: 'start' },
)
defineOptions({ inheritAttrs: false })
defineSlots<{
  trigger: (scope: { props: Record<string, unknown>; open: boolean }) => unknown
  default: () => unknown
}>()

const emit = defineEmits<{
  /** The menu finished opening, and its first item has the focus. */
  opened: []
}>()

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <Menu
    v-model:open="open"
    :modal="false"
    @open-change-complete="isOpen => isOpen && emit('opened')"
  >
    <MenuTrigger>
      <template #render="{ props }"><slot name="trigger" :props :open /></template>
    </MenuTrigger>
    <MenuContent
      class="popup"
      :align
      :side-offset="4"
      :collision-padding="8"
      :aria-label="label"
      v-bind="$attrs"
    >
      <ScrollArea class="popup-scroll" role="group" tabindex="-1"><slot /></ScrollArea>
    </MenuContent>
  </Menu>
</template>
