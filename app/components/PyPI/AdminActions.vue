<script setup lang="ts">
const props = defineProps<{
  packageName?: string | null
  variant?: 'menu' | 'contextual'
}>()

const actions = usePypiAdminActions(() =>
  props.variant === 'contextual' ? props.packageName?.trim() || null : null,
)
</script>

<template>
  <div class="py-1">
    <LinkBase
      v-for="action in actions"
      :key="action.id"
      :to="action.to"
      no-underline
      class="w-full flex items-center gap-x-3 px-3 py-2 rounded-md hover:bg-bg-muted transition-colors duration-200"
    >
      <span class="w-8 h-8 rounded-full bg-bg-muted flex items-center justify-center">
        <span :class="action.icon" class="w-4 h-4 text-fg-muted" aria-hidden="true" />
      </span>
      <span class="flex-1 min-w-0">
        <span class="font-mono text-sm text-fg block">{{ action.label }}</span>
        <span class="text-xs text-fg-subtle">{{ action.description }}</span>
      </span>
    </LinkBase>
  </div>
</template>
