<script setup lang="ts">
import type { SelectBaseProps } from './types'

const SELECT_FIELD_LABEL_SIZES = {
  sm: 'text-2xs',
  md: 'text-xs',
  lg: 'text-sm',
}

const model = defineModel<string>()

interface SelectFieldProps extends SelectBaseProps {
  /** Without it, render your own label with the id `<id>-label`. */
  label?: string
  /** Visually hide label */
  hiddenLabel?: boolean
  id: string
  /** Render select full width */
  block?: boolean
}

withDefaults(defineProps<SelectFieldProps>(), { size: 'md' })
</script>

<template>
  <div>
    <label
      v-if="label"
      :id="`${id}-label`"
      :for="id"
      class="block mb-1 font-mono text-fg-subtle tracking-wide uppercase"
      :class="[hiddenLabel ? 'sr-only' : '', SELECT_FIELD_LABEL_SIZES[size]]"
      >{{ label }}</label
    >
    <SelectBase
      :id
      :aria-labelledby="`${id}-label`"
      v-model="model"
      :items
      :size
      :disabled
      :class="{ 'w-full': block }"
    />
  </div>
</template>
