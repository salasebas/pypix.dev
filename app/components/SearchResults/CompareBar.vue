<script setup lang="ts">
const selecting = defineModel<boolean>('selecting', { required: true })

const { selectedPackages, selectedPackagesParam, canSelectMore, clearSelectedPackages } =
  usePackageSelection()

const startButton = useTemplateRef('startButton')
const cancelButton = useTemplateRef('cancelButton')

async function start() {
  selecting.value = true
  await nextTick()
  cancelButton.value?.focus()
}

async function stop() {
  selecting.value = false
  clearSelectedPackages()
  await nextTick()
  startButton.value?.focus()
}

useEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !selecting.value) return
  const target = event.target as HTMLElement
  if (target.closest('[role="dialog"], dialog, input:not([type="checkbox"])')) return
  stop()
})
</script>

<template>
  <div
    class="bg-bg h-14 mb-2 flex items-center justify-between gap-3"
    :class="{ 'sticky top-14 z-10': selecting }"
  >
    <p class="text-fg-muted text-sm font-mono min-w-0">
      <slot v-if="!selecting" />
      <span v-else aria-live="polite">{{
        !canSelectMore
          ? $t('package.card.select_maximum', MAX_PACKAGE_SELECTION)
          : selectedPackages.length
            ? $t('action_bar.selection', selectedPackages.length)
            : $t('search.compare_hint')
      }}</span>
    </p>
    <div v-if="selecting" class="flex items-center gap-2 shrink-0">
      <ButtonBase ref="cancelButton" class="h-9" @click="stop">{{
        $t('common.cancel')
      }}</ButtonBase>
      <LinkBase
        :to="{ name: 'compare', query: { packages: selectedPackagesParam } }"
        :disabled="selectedPackages.length < 2"
        variant="button-primary"
        class="h-9"
      >
        {{ $t('package.links.compare') }}
      </LinkBase>
    </div>
    <ButtonBase
      v-else
      ref="startButton"
      class="h-9 shrink-0"
      classicon="i-lucide:git-compare"
      @click="start"
    >
      {{ $t('package.links.compare') }}
    </ButtonBase>
  </div>
</template>
