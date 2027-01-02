<script setup lang="ts" generic="T extends string | number">
defineProps<{
  label: string
  options: readonly { value: T; label: string; icon?: string }[]
  compact?: boolean
  /** Shows only the icons. Labels stay available to screen readers and as tooltips. */
  iconOnly?: boolean
}>()

const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    class="segments"
    :class="{ compact, 'text-xs': compact, 'icon-only': iconOnly }"
    role="group"
    :aria-label="label"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      :title="iconOnly ? option.label : undefined"
      @click="model = option.value"
    >
      <SelectionIndicator v-if="model === option.value" class="bg-bg-elevated" />
      <span v-if="option.icon" class="icon w-4 h-4" :class="option.icon" aria-hidden="true" />
      <span :class="{ 'sr-only': iconOnly }">{{ option.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.segments {
  display: flex;
  isolation: isolate;
  gap: 0.1875rem;
  padding: 0.1875rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  min-block-size: 1.875rem;
  padding-inline: 0.5625rem;
  border-radius: calc(var(--radius-md) - 0.1875rem);
  color: var(--fg-muted);
  cursor: pointer;
  white-space: nowrap;
  touch-action: manipulation;
}

.compact button {
  padding-inline: 0.375rem;
}

[aria-pressed='true'] {
  color: var(--fg);
}

[aria-pressed='true'] .icon {
  color: var(--accent);
}

@media (hover: hover) and (pointer: fine) {
  button[aria-pressed='false']:hover {
    color: var(--accent);
  }
}

@media (pointer: coarse) {
  button {
    min-block-size: 2.75rem;
    min-inline-size: 2.75rem;
  }
}

@container (width < 35rem) {
  .segments {
    font-size: clamp(0.75rem, 4cqi, 0.8125rem);
  }

  .segments:not(.icon-only) .icon {
    display: none;
  }
}
</style>
