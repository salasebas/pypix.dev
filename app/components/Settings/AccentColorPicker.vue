<script setup lang="ts">
import { useAccentColor } from '~/composables/useSettings'

const { accentColors, selectedAccentColor, setAccentColor } = useAccentColor()

onPrehydrate(el => {
  const id = document.documentElement.dataset.accent ?? 'python'
  for (const input of el.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = input.value === id
    input.toggleAttribute('checked', input.checked)
  }
})
</script>

<template>
  <fieldset
    class="flex flex-wrap items-center gap-x-1.5 gap-y-3 sm:gap-4 has-[input:focus-visible]:(outline-solid outline-accent/70 outline-offset-4) rounded-xl w-fit"
  >
    <legend class="sr-only">{{ $t('settings.accent_colors.label') }}</legend>
    <label
      v-for="color in accentColors"
      :key="color.id"
      :title="color.label"
      class="size-6 rounded-full transition-transform duration-150 motion-safe:hover:scale-110 has-[:checked]:(ring-2 ring-fg ring-offset-2 ring-offset-bg-subtle) has-[:focus-visible]:(ring-2 ring-fg ring-offset-2 ring-offset-bg-subtle)"
      :class="color.id === 'neutral' ? 'flex items-center justify-center bg-fg' : ''"
      :style="{ backgroundColor: `var(--swatch-${color.id})` }"
    >
      <input
        type="radio"
        name="accent-color"
        class="sr-only"
        :value="color.id"
        :checked="selectedAccentColor === color.id"
        :aria-label="color.label"
        @change="setAccentColor(color.id)"
      />
      <span v-if="color.id === 'neutral'" class="i-lucide:ban size-4 text-bg" aria-hidden="true" />
    </label>
  </fieldset>
</template>

<style scoped>
@media (forced-colors: active) {
  /* keep accent radio swatches visible in forced colors. */
  label {
    forced-color-adjust: none;
    border: 1px solid CanvasText;

    &:has(> input:checked) {
      outline: 2px solid Highlight;
      outline-offset: 2px;
    }
  }
}
</style>
