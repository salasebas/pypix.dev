<script setup lang="ts">
const props = defineProps<{
  name: string
  version?: string
  selecting?: boolean
  showCommand?: boolean
}>()

const { isPackageSelected, canSelectMore } = usePackageSelection()
const isSelected = computed(() => isPackageSelected(props.name))

const { settings } = useSettings()
const needsVersion = computed(() => settings.value.pythonVersionStyle === 'exact' && !props.version)
const { installCommand, copied, copyInstallCommand } = useInstallCommand(
  () => props.name,
  () => props.version ?? null,
  null,
  null,
)
</script>

<template>
  <span v-if="selecting" class="size-9 flex items-center justify-center shrink-0">
    <span
      class="size-5"
      :class="[
        isSelected ? 'i-lucide:circle-check text-accent' : 'i-lucide:circle text-fg-subtle',
        { 'opacity-40': !isSelected && !canSelectMore },
      ]"
      aria-hidden="true"
    />
  </span>
  <button
    v-else
    type="button"
    :disabled="needsVersion || undefined"
    class="relative z-1 shrink-0 h-9 min-w-9 rounded-md font-mono text-xs text-fg-muted enabled:hover:(text-fg bg-bg-elevated) disabled:(opacity-40 cursor-not-allowed) inline-flex items-center justify-center gap-2 motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-97"
    :class="{ 'border border-border bg-bg sm:px-3': showCommand }"
    :aria-label="`${$t('package.get_started.copy_command')}: ${installCommand}`"
    :title="installCommand"
    @click="copyInstallCommand"
  >
    <span v-if="showCommand" class="max-sm:hidden max-w-64 truncate" dir="ltr">{{
      installCommand
    }}</span>
    <span
      class="size-4 shrink-0"
      :class="copied ? 'i-lucide:check text-accent' : 'i-lucide:copy'"
      aria-hidden="true"
    />
    <span class="sr-only" aria-live="polite">{{ copied ? $t('common.copied') : '' }}</span>
  </button>
</template>
