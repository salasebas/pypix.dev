<script setup lang="ts">
import type { PackageFileContentResponse } from '#shared/types/npm-registry'

interface BreadcrumbItem {
  name: string
  path: string
}

const props = defineProps<{
  filePath?: string | null
  loading: boolean
  isViewingFile: boolean
  isBinaryFile: boolean
  fileContent: PackageFileContentResponse | null | undefined
  markdownViewMode: 'preview' | 'code'
  selectedLines: { start: number; end: number } | null
  getCodeUrlWithPath: (path?: string) => string
  packageName: string
  version: string
}>()

const emit = defineEmits<{
  'update:markdownViewMode': [value: 'preview' | 'code']
  'mobile-tree-drawer-toggle': []
}>()

const { toggleCodeContainer } = useCodeContainer()

const markdownViewModes = [
  {
    value: 'preview' as const,
    label: $t('code.markdown_view_mode.preview'),
  },
  {
    value: 'code' as const,
    label: $t('code.markdown_view_mode.code'),
  },
]

// Build breadcrumb path segments
const breadcrumbs = computed<{
  items: BreadcrumbItem[]
  current: string
}>(() => {
  const parts = props.filePath?.split('/').filter(Boolean) ?? []
  const result: {
    items: BreadcrumbItem[]
    current: string
  } = {
    items: [],
    current: parts.at(-1) ?? '',
  }

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]
    if (part) {
      result.items.push({
        name: part,
        path: parts.slice(0, i + 1).join('/'),
      })
    }
  }

  return result
})

const { copied: fileContentCopied, copy: copyFileContent } = useClipboard({
  source: () => props.fileContent?.content || '',
  copiedDuring: 2000,
})

// Copy link to current line(s)
const { copied: permalinkCopied, copy: copyPermalink } = useClipboard({ copiedDuring: 2000 })

function copyPermalinkUrl() {
  const url = new URL(window.location.href)
  copyPermalink(url.toString())
}
</script>

<template>
  <div
    class="sticky flex-split h-11 max-md:(h-20 top-32 flex-col items-start) z-5 top-25 gap-0 bg-bg-subtle border-b border-border px-2 py-1 text-nowrap max-w-full"
  >
    <div class="flex items-center w-full h-full relative">
      <!-- Breadcrumb navigation -->
      <nav
        :aria-label="$t('code.file_path')"
        class="flex items-center gap-0.5 font-mono text-sm overflow-x-auto"
        dir="ltr"
      >
        <NuxtLink
          v-if="filePath"
          :to="getCodeUrlWithPath()"
          class="text-fg-muted hover:text-fg transition-colors shrink-0"
        >
          ~
        </NuxtLink>
        <span class="max-md:hidden">
          <template v-for="crumb in breadcrumbs.items" :key="crumb.path">
            <span class="text-fg-subtle">/</span>
            <NuxtLink
              :to="getCodeUrlWithPath(crumb.path)"
              class="text-fg-muted hover:text-fg transition-colors"
            >
              {{ crumb.name }}
            </NuxtLink>
          </template>
        </span>
        <!-- Show dropdown with path elements on small screens -->
        <span v-if="breadcrumbs.items.length" class="md:hidden">
          <span class="text-fg-subtle">/</span>
          <MenuBase :label="$t('code.file_path')">
            <template #trigger="{ props: trigger }">
              <ButtonBase
                v-bind="trigger"
                size="sm"
                class="px-2 py-1 mx-1"
                :aria-label="$t('code.open_path_dropdown')"
              >
                ...
              </ButtonBase>
            </template>
            <MenuItem
              v-for="(crumb, index) in breadcrumbs.items"
              :key="crumb.path"
              :to="getCodeUrlWithPath(crumb.path)"
              icon="i-lucide:folder"
              :style="{ paddingInlineStart: `${0.625 + index}rem` }"
            >
              <span class="min-w-0 break-all">{{ crumb.name }}</span>
            </MenuItem>
          </MenuBase>
        </span>
        <template v-if="breadcrumbs.current">
          <span class="text-fg-subtle">/</span>
          <span class="text-fg">{{ breadcrumbs.current }}</span>
        </template>
      </nav>
    </div>
    <div class="flex max-md:(w-full justify-between border-border border-t pt-1)">
      <!-- Toggle button (mobile only) -->
      <ButtonBase
        class="md:hidden px-2"
        :aria-label="$t('code.toggle_tree')"
        @click="emit('mobile-tree-drawer-toggle')"
        classicon="i-lucide:folder-code"
      />
      <div class="flex items-center gap-2">
        <template v-if="isViewingFile && !isBinaryFile && fileContent">
          <SegmentedControl
            v-if="fileContent?.markdownHtml"
            :model-value="markdownViewMode"
            :label="$t('code.markdown_view_mode.label')"
            :options="markdownViewModes"
            compact
            @update:model-value="emit('update:markdownViewMode', $event)"
          />
          <TooltipApp :text="$t('code.copy_link')" position="top">
            <ButtonBase
              v-if="selectedLines"
              class="py-1 px-3"
              :classicon="permalinkCopied ? 'i-lucide:check' : 'i-lucide:file-braces-corner'"
              :aria-label="$t('code.copy_link')"
              @click="copyPermalinkUrl"
            />
          </TooltipApp>
          <TooltipApp :text="$t('code.copy_content')" position="top">
            <ButtonBase
              v-if="!!fileContent?.content"
              class="px-3"
              :classicon="fileContentCopied ? 'i-lucide:check' : 'i-lucide:copy'"
              :aria-label="$t('code.copy_content')"
              @click="copyFileContent()"
            />
          </TooltipApp>
          <TooltipApp :text="$t('code.open_raw_file')" position="top">
            <LinkBase
              variant="button-secondary"
              :to="`https://cdn.jsdelivr.net/npm/${packageName}@${version}/${filePath}`"
              class="px-3"
              :aria-label="$t('code.open_raw_file')"
            />
          </TooltipApp>
        </template>
        <TooltipApp :text="$t('code.toggle_container')" position="top">
          <ButtonBase
            class="px-3 max-xl:hidden"
            :disabled="loading"
            classicon="i-lucide:unfold-horizontal [.container-full_&]:i-lucide:fold-horizontal"
            :aria-label="$t('code.toggle_container')"
            @click="toggleCodeContainer()"
          />
        </TooltipApp>
      </div>
    </div>
  </div>
</template>
