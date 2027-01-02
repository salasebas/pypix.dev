<script setup lang="ts">
import type { IconClass } from '~/types'

defineOptions({ name: 'TabItem', inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    value: string
    icon?: IconClass
    tabId?: string
    variant?: 'primary' | 'secondary'
    size?: 'sm' | 'md'
  }>(),
  {
    variant: 'secondary',
    size: 'md',
  },
)

const attrs = useAttrs()

const selected = inject<WritableComputedRef<string>>('tabs-selected')
const getTabId = inject<(value: string) => string>('tabs-tab-id')
const getPanelId = inject<(value: string) => string>('tabs-panel-id')
if (!selected || !getTabId || !getPanelId) {
  throw new Error('TabItem must be used inside a TabRoot component')
}
const isSelected = computed(() => selected.value === props.value)
const resolvedTabId = computed(() => props.tabId ?? getTabId(props.value))
const resolvedPanelId = computed(() => getPanelId(props.value))
const select = () => {
  selected.value = props.value
}
</script>

<template>
  <ButtonBase
    :id="resolvedTabId"
    role="tab"
    :aria-selected="isSelected ? 'true' : 'false'"
    :aria-controls="resolvedPanelId"
    :tabindex="isSelected ? -1 : 0"
    :data-selected="isSelected ? '' : undefined"
    :variant
    :size
    class="tab-item relative"
    v-bind="attrs"
    @click="select"
  >
    <SelectionIndicator
      v-if="isSelected"
      class="-m-px border border-solid border-border bg-bg shadow-[0_1px_2px_rgb(0_0_0/0.05)]"
    />
    <span v-if="icon" :class="icon" class="size-[1em]" aria-hidden="true" />
    <slot />
  </ButtonBase>
</template>

<style scoped>
.tab-item {
  border-style: solid;
  border-color: transparent;
  color: var(--fg-subtle);
  transition:
    color 150ms,
    background-color 150ms,
    border-color 150ms;
}

.tab-item:hover {
  color: var(--fg);
}

.tab-item[data-selected] {
  background-color: transparent;
  transition: color 150ms;
  color: var(--fg);
}
</style>
