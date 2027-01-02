<script setup lang="ts">
/** A setting in a menu that turns on and off. The menu stays open. */
import { MenuCheckboxItem, MenuItemIndicator } from '@ui-sdk/vue/menu'

defineProps<{ value: string; disabled?: boolean }>()
const checked = defineModel<boolean>('checked', { required: true })
</script>

<template>
  <MenuCheckboxItem
    v-model:checked="checked"
    class="popup-item font-mono"
    :value
    :disabled="disabled || undefined"
  >
    <span class="size-3.5 shrink-0 flex" aria-hidden="true">
      <MenuItemIndicator class="i-lucide:check size-3.5 text-accent" />
    </span>
    <slot />
  </MenuCheckboxItem>
</template>
