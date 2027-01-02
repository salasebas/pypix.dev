<script setup lang="ts">
const actions = usePypiAdminActions()
</script>

<template>
  <div class="flex min-w-28 justify-end">
    <MenuBase align="end" :label="$t('account_menu.connect')" class="w-76">
      <template #trigger="{ props: trigger }">
        <ButtonBase v-bind="trigger" class="border-none sm:min-h-[2.25rem]">
          {{ $t('account_menu.connect') }}
          <span class="popup-chevron i-lucide:chevron-down" aria-hidden="true" />
        </ButtonBase>
      </template>
      <MenuItem v-for="action in actions" :key="action.id" :to="action.to" class="gap-3 py-2">
        <span class="size-8 shrink-0 rounded-full bg-bg-muted flex items-center justify-center">
          <span :class="action.icon" class="size-4" aria-hidden="true" />
        </span>
        <span class="flex-1 min-w-0">
          <span class="block text-sm text-fg">{{ action.label }}</span>
          <span class="block text-xs text-fg-subtle">{{ action.description }}</span>
        </span>
      </MenuItem>
    </MenuBase>
  </div>
</template>
