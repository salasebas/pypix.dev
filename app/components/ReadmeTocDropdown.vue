<script setup lang="ts">
import type { TocItem } from '#shared/types/readme'

const props = defineProps<{
  toc: TocItem[]
  activeId?: string | null
}>()

interface TocNode extends TocItem {
  children: TocNode[]
}

function buildTocTree(items: TocItem[]): TocNode[] {
  const result: TocNode[] = []
  const stack: TocNode[] = []

  for (const item of items) {
    const node: TocNode = { ...item, children: [] }

    // Find parent: look for the last item with smaller depth
    while (stack.length > 0 && stack[stack.length - 1]!.depth >= item.depth) {
      stack.pop()
    }

    if (stack.length === 0) {
      result.push(node)
    } else {
      stack[stack.length - 1]!.children.push(node)
    }

    stack.push(node)
  }

  return result
}

const tocTree = computed(() => buildTocTree(props.toc))

const items = computed(() => {
  const flatten = (nodes: TocNode[], level = 0): { item: TocNode; level: number }[] =>
    nodes.flatMap(item => [{ item, level }, ...flatten(item.children, level + 1)])
  return flatten(tocTree.value).filter(({ level }) => level < 3)
})

const INDENTS = ['', 'ps-6', 'ps-9']

const menuId = useId()

function focusActiveItem() {
  const menu = document.getElementById(menuId)
  const hasMoved = menu?.querySelector('[role="menuitem"]') !== document.activeElement
  if (!hasMoved) menu?.querySelector<HTMLElement>('[aria-current]')?.focus()
}
</script>

<template>
  <MenuBase
    :id="menuId"
    align="end"
    :label="$t('package.readme.toc_title')"
    class="w-64"
    @opened="focusActiveItem"
  >
    <template #trigger="{ props: trigger }">
      <ButtonBase
        v-bind="trigger"
        :aria-label="$t('package.readme.toc_title')"
        classicon="i-lucide:list"
        class="px-2.5"
      >
        <span class="popup-chevron i-lucide:chevron-down" aria-hidden="true" />
      </ButtonBase>
    </template>
    <MenuItem
      v-for="{ item, level } in items"
      :key="item.id"
      :to="`#${item.id}`"
      class="font-sans"
      :class="INDENTS[level]"
      :aria-current="activeId === item.id ? 'location' : undefined"
      dir="auto"
    >
      <span class="truncate">{{ item.text }}</span>
    </MenuItem>
  </MenuBase>
</template>
