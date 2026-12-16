<script setup lang="ts">
const { backgroundThemes, selectedBackgroundTheme, setBackgroundTheme } = useBackgroundTheme()

onPrehydrate(el => {
  const settings = JSON.parse(localStorage.getItem('npmx-settings') || '{}')
  const id = settings.preferredBackgroundTheme
  for (const input of el.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = input.value === id
    input.toggleAttribute('checked', input.checked)
  }
})
</script>

<template>
  <fieldset
    class="flex items-center gap-4 has-[input:focus-visible]:(outline-solid outline-accent/70 outline-offset-4) rounded-xl w-fit"
  >
    <legend class="sr-only">{{ $t('settings.background_themes.label') }}</legend>
    <label
      v-for="theme in backgroundThemes"
      :key="theme.id"
      class="size-6 rounded-full transition-transform duration-150 motion-safe:hover:scale-110 has-[:checked]:(ring-2 ring-fg ring-offset-2 ring-offset-bg-subtle) has-[:focus-visible]:(ring-2 ring-fg ring-offset-2 ring-offset-bg-subtle)"
      :style="{ backgroundColor: theme.value }"
    >
      <input
        type="radio"
        name="background-theme"
        class="sr-only"
        :value="theme.id"
        :checked="selectedBackgroundTheme === theme.id"
        :aria-label="theme.label"
        @change="setBackgroundTheme(theme.id)"
      />
    </label>
  </fieldset>
</template>

<style scoped>
@media (forced-colors: active) {
  /* keep background theme swatches visible in forced colors. */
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
