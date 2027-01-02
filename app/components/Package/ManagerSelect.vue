<script setup lang="ts">
import { Select, SelectTrigger } from '@ui-sdk/vue/select'

const selectedPM = useSelectedPackageManager()

const current = useAfterHydration(selectedPM, DEFAULT_SETTINGS.pythonInstaller)

const items = packageManagers.map(({ id, label }) => ({ value: id, label }))

function select(value: unknown) {
  const manager = packageManagers.find(({ id }) => id === value)
  if (manager) selectedPM.value = manager.id
}
</script>

<template>
  <Select :items :value="current" @value-change="select">
    <SelectTrigger
      class="cursor-pointer flex items-center gap-1.5 px-2 py-2 font-mono text-xs text-fg-muted bg-bg-subtle border border-border-subtle border-solid rounded-md transition-colors duration-150 hover:(text-fg border-border-hover)"
      :aria-label="$t('package.get_started.pm_label')"
    >
      <template v-for="pmOption in packageManagers" :key="pmOption.id">
        <span
          class="inline-block h-3 w-3 pm-select-content"
          :class="pmOption.icon"
          :data-pm-select="pmOption.id"
          aria-hidden="true"
        />
        <span class="pm-select-content" :data-pm-select="pmOption.id">{{ pmOption.label }}</span>
      </template>
      <span class="popup-chevron i-lucide:chevron-down" aria-hidden="true" />
    </SelectTrigger>
    <SelectOptions data-testid="package-manager-dropdown">
      <SelectOption v-for="pm in packageManagers" :key="pm.id" :value="pm.id" :label="pm.label">
        <span class="size-3.5 shrink-0" :class="pm.icon" aria-hidden="true" />
      </SelectOption>
    </SelectOptions>
  </Select>
</template>

<style>
:root[data-pm] .pm-select-content {
  display: none;
}

:root[data-pm='uv'] [data-pm-select='uv'],
:root[data-pm='pip'] [data-pm-select='pip'],
:root[data-pm='poetry'] [data-pm-select='poetry'],
:root[data-pm='pipenv'] [data-pm-select='pipenv'],
:root[data-pm='conda'] [data-pm-select='conda'] {
  display: inline-block;
}

/* Fallback: when no data-pm is set, uv is selected by default */
:root:not([data-pm]) .pm-select-content:not([data-pm-select='uv']) {
  display: none;
}
</style>
