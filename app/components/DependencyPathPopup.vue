<script setup lang="ts">
defineProps<{
  /** Dependency path from root to vulnerable package (readonly from VulnerabilityTreeResult) */
  path: readonly string[]
}>()

const isOpen = shallowRef(false)

// Parse package string "name@version" into { name, version }
function parsePackageString(pkg: string): { name: string; version: string } {
  const atIndex = pkg.lastIndexOf('@')
  if (atIndex > 0) {
    return { name: pkg.slice(0, atIndex), version: pkg.slice(atIndex + 1) }
  }
  return { name: pkg, version: '' }
}
</script>

<template>
  <PopoverBase v-model:open="isOpen" :label="$t('package.vulnerabilities.path')" class="min-w-64">
    <template #trigger="{ props: trigger }">
      <button
        v-bind="trigger"
        type="button"
        class="path-badge font-mono text-3xs px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-400 transition-colors duration-200 ease-out whitespace-nowrap flex items-center gap-1 cursor-pointer hover:bg-amber-500/20 hover:border-amber-500/50"
        @click.stop
      >
        <span class="i-lucide:network w-3 h-3" aria-hidden="true" />
        <span>{{ $t('package.vulnerabilities.path') }}</span>
      </button>
    </template>
    <ul class="list-none m-0 popup-scroll p-2 space-y-0.5 overflow-auto overscroll-contain">
      <li
        v-for="(pathItem, idx) in path"
        :key="idx"
        class="font-mono text-xs"
        :style="{ paddingLeft: `${idx * 12}px` }"
      >
        <span v-if="idx > 0" class="text-fg-subtle me-1">└─</span>
        <NuxtLink
          :to="
            packageRoute(parsePackageString(pathItem).name, parsePackageString(pathItem).version)
          "
          class="hover:underline"
          :class="idx === path.length - 1 ? 'text-fg font-medium' : 'text-fg-muted'"
          @click="isOpen = false"
        >
          {{ pathItem }}
        </NuxtLink>
        <span v-if="idx === path.length - 1" class="ms-1 text-amber-500">⚠</span>
      </li>
    </ul>
  </PopoverBase>
</template>
