<script setup lang="ts">
/**
 * A button that opens a list to choose one value from. It looks the same on every platform.
 * Attributes apply to the button, so name it with `aria-label` or use `SelectField`.
 */
import { Select, SelectTrigger, SelectValue } from '@ui-sdk/vue/select'
import type { SelectBaseProps } from './types'

const SELECT_SIZES = {
  sm: 'min-h-8 text-xs ps-2.5 pe-2 gap-1.5 rounded-md',
  md: 'min-h-10 text-sm ps-3 pe-2.5 gap-2 rounded-lg',
  lg: 'min-h-14 text-base ps-6 pe-5 gap-3 rounded-xl',
}

defineOptions({ inheritAttrs: false })

const model = defineModel<string>()

withDefaults(defineProps<SelectBaseProps>(), { size: 'md' })

function select(value: unknown) {
  if (typeof value === 'string') model.value = value
}
</script>

<template>
  <Select
    :items="[...items]"
    :value="model ?? null"
    :disabled="disabled || undefined"
    @value-change="select"
  >
    <SelectTrigger
      class="inline-flex items-center justify-between max-w-full bg-bg border border-border font-mono text-fg text-start cursor-pointer transition-[border-color,outline-color] duration-200 hover:enabled:border-fg-subtle active:enabled:border-accent data-open:border-accent disabled:(opacity-50 cursor-not-allowed)"
      :class="SELECT_SIZES[size]"
      v-bind="$attrs"
    >
      <SelectValue class="truncate" />
      <span class="popup-chevron i-lucide:chevron-down text-fg-subtle" aria-hidden="true" />
    </SelectTrigger>
    <SelectOptions>
      <SelectOption v-for="item in items" :key="item.value" v-bind="item" />
    </SelectOptions>
  </Select>
</template>
