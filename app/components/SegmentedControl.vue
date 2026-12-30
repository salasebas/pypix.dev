<script setup lang="ts" generic="T extends string | number">
defineProps<{
  label: string
  options: readonly { value: T; label: string; icon?: string }[]
  compact?: boolean
}>()

const model = defineModel<T>({ required: true })
const indicator = useTemplateRef<HTMLSpanElement[]>('indicator')

async function select(value: T, event: MouseEvent) {
  if (value === model.value) return

  const animate =
    event.detail > 0 && window.matchMedia('(prefers-reduced-motion: no-preference)').matches
  const before = animate ? indicator.value?.[0]?.getBoundingClientRect() : undefined
  model.value = value
  if (!before?.width) return

  await nextTick()
  const current = indicator.value?.[0]
  if (!current || model.value !== value) return

  const after = current.getBoundingClientRect()
  if (!after.width) return
  current.animate(
    [
      {
        transform: `translateX(${before.left - after.left}px) scaleX(${before.width / after.width})`,
      },
      { transform: 'none' },
    ],
    { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  )
}
</script>

<template>
  <div class="segments" :class="{ compact, 'text-xs': compact }" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      @click="select(option.value, $event)"
    >
      <span v-if="model === option.value" ref="indicator" class="indicator" aria-hidden="true" />
      <span v-if="option.icon" class="icon w-4 h-4" :class="option.icon" aria-hidden="true" />
      {{ option.label }}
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
  border-radius: 0.4375rem;
}

button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  min-block-size: 1.875rem;
  padding-inline: 0.5625rem;
  border-radius: 0.25rem;
  color: var(--fg-muted);
  cursor: pointer;
  touch-action: manipulation;
}

.compact button {
  padding-inline: 0.375rem;
  white-space: nowrap;
}

.indicator {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  border-radius: inherit;
  background: var(--bg-elevated);
  transform-origin: left;
}

[aria-pressed='true'] {
  color: var(--fg);
}

[aria-pressed='true'] .icon {
  color: var(--accent);
}

@media (hover: hover) and (pointer: fine) {
  button:hover {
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
}
</style>
