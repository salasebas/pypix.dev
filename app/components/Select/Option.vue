<script setup lang="ts">
import { SelectItem, SelectItemIndicator } from '@ui-sdk/vue/select'
import type { SelectItem as Item } from './types'

defineProps<Item>()
</script>

<template>
  <SelectItem class="popup-item font-mono" :value :label :disabled="disabled || undefined">
    <slot />
    <span class="flex-1 min-w-0 [overflow-wrap:anywhere]">{{ label }}</span>
    <span class="size-3.5 shrink-0 flex" aria-hidden="true">
      <SelectItemIndicator class="i-lucide:check size-3.5 text-accent" />
    </span>
  </SelectItem>
</template>
