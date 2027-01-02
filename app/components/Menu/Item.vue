<script setup lang="ts">
/** An action in a menu, or a link when it has `to`. */
import { MenuItem } from '@ui-sdk/vue/menu'
import type { NuxtLinkProps } from '#app'
import { NuxtLink } from '#components'
import type { IconClass } from '~/types'

const props = defineProps<{
  to?: NuxtLinkProps['to']
  icon?: IconClass
  disabled?: boolean
}>()

const isExternal = computed(
  () => typeof props.to === 'string' && /^(?:https?:)?\/\//.test(props.to),
)
</script>

<template>
  <MenuItem v-if="to" class="popup-item font-mono" :disabled="disabled || undefined">
    <template #render="{ props: itemProps }">
      <NuxtLink v-bind="itemProps" :to :target="isExternal ? '_blank' : undefined">
        <span v-if="icon" class="size-4 shrink-0" :class="icon" aria-hidden="true" />
        <slot />
      </NuxtLink>
    </template>
  </MenuItem>
  <MenuItem v-else class="popup-item font-mono" :disabled="disabled || undefined">
    <span v-if="icon" class="size-4 shrink-0" :class="icon" aria-hidden="true" />
    <slot />
  </MenuItem>
</template>
