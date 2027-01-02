<script setup lang="ts">
import type { LocationQueryRaw, RouteLocationRaw } from 'vue-router'
import type { RouteNamedMap } from 'vue-router/auto-routes'
import { ADDITIONAL_ICONS, getFileIcon } from '~/utils/file-icons'

const props = defineProps<{
  tree: PackageFileTree[]
  currentPath: string
  baseUrl: string
  baseRoute: Pick<RouteNamedMap['code'], 'params'> & { query?: LocationQueryRaw }
  depth?: number
}>()

const depth = computed(() => props.depth ?? 0)

// Check if a node or any of its children is currently selected
function isNodeActive(node: PackageFileTree): boolean {
  if (props.currentPath === node.path) return true
  if (props.currentPath.startsWith(node.path + '/')) return true
  return false
}

// Build route object for a file path
function getFileRoute(nodePath: string): RouteLocationRaw {
  return {
    name: 'code',
    params: {
      org: props.baseRoute.params.org ?? null,
      packageName: props.baseRoute.params.packageName,
      version: props.baseRoute.params.version,
      filePath: nodePath ?? '',
    },
    query: props.baseRoute.query,
  }
}

const { toggleDir, isExpanded, autoExpandAncestors } = useFileTreeState(props.baseUrl)

// Auto-expand directories in the current path
watch(
  () => props.currentPath,
  path => {
    if (depth.value === 0 && path) {
      autoExpandAncestors(path)
    }
  },
  { immediate: true },
)
</script>

<template>
  <ul class="list-none m-0 p-0" :class="depth === 0 ? 'py-2' : ''">
    <li v-for="node in tree" :key="node.path">
      <!-- Directory -->
      <template v-if="node.type === 'directory'">
        <ButtonBase
          class="cursor-pointer w-full justify-start! rounded-none! border-none! transition-[color,background-color]! duration-100!"
          block
          :aria-pressed="isNodeActive(node)"
          :style="{ paddingLeft: `${depth * 12 + 12}px` }"
          @click="toggleDir(node.path)"
          :aria-expanded="isExpanded(node.path)"
        >
          <span
            class="i-lucide:chevron-right size-[1em] shrink-0 motion-safe:transition-transform motion-safe:duration-250"
            :class="{ 'rotate-90': isExpanded(node.path) }"
            aria-hidden="true"
          />
          <svg
            class="size-[1em] me-1 shrink-0"
            :class="isExpanded(node.path) ? 'text-yellow-500' : 'text-yellow-600'"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <use
              :href="`/file-tree-sprite.svg#${isExpanded(node.path) ? ADDITIONAL_ICONS['folder-open'] : ADDITIONAL_ICONS['folder']}`"
            />
          </svg>
          <span class="truncate">{{ node.name }}</span>
        </ButtonBase>
        <CollapsiblePanel v-if="node.children" :open="isExpanded(node.path)" unmount-on-close>
          <CodeFileTree
            :tree="node.children"
            :current-path="currentPath"
            :base-url="baseUrl"
            :base-route="baseRoute"
            :depth="depth + 1"
          />
        </CollapsiblePanel>
      </template>

      <!-- File -->
      <template v-else>
        <LinkBase
          variant="button-secondary"
          :to="getFileRoute(node.path)"
          :aria-current="currentPath === node.path"
          class="w-full justify-start! rounded-none! border-none! transition-[color,background-color]! duration-100!"
          block
          :style="{ paddingLeft: `${depth * 12 + 32}px` }"
        >
          <svg class="size-[1em] me-1 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
            <use :href="`/file-tree-sprite.svg#${getFileIcon(node.name)}`" />
          </svg>
          <span class="truncate">{{ node.name }}</span>
        </LinkBase>
      </template>
    </li>
  </ul>
</template>
