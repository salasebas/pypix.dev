<script setup lang="ts">
import type { CommandPaletteContextCommandInput } from '~/types/command-palette'

const props = defineProps<{
  links: PlaygroundLink[]
}>()

// Map provider id to icon class
const providerIcons: Record<string, string> = {
  'stackblitz': 'i-simple-icons:stackblitz',
  'codesandbox': 'i-simple-icons:codesandbox',
  'codepen': 'i-simple-icons:codepen',
  'replit': 'i-simple-icons:replit',
  'gitpod': 'i-simple-icons:gitpod',
  'vue-playground': 'i-simple-icons:vuedotjs',
  'nuxt-new': 'i-simple-icons:nuxtdotjs',
  'vite-new': 'i-simple-icons:vite',
  'jsfiddle': 'i-lucide:code',
  'typescript-playground': 'i-simple-icons:typescript',
  'solid-playground': 'i-simple-icons:solid',
  'svelte-playground': 'i-simple-icons:svelte',
  'tailwind-playground': 'i-simple-icons:tailwindcss',
  'storybook': 'i-simple-icons:storybook',
  'marko-playground': 'i-simple-icons:marko',
}

// Map provider id to color class
const providerColors: Record<string, string> = {
  'stackblitz': 'text-provider-stackblitz',
  'codesandbox': 'text-provider-codesandbox',
  'codepen': 'text-provider-codepen',
  'replit': 'text-provider-replit',
  'gitpod': 'text-provider-gitpod',
  'vue-playground': 'text-provider-vue',
  'nuxt-new': 'text-provider-nuxt',
  'vite-new': 'text-provider-vite',
  'jsfiddle': 'text-provider-jsfiddle',
  'typescript-playground': 'text-provider-typescript',
  'solid-playground': 'text-provider-solid',
  'svelte-playground': 'text-provider-svelte',
  'tailwind-playground': 'text-provider-tailwind',
  'storybook': 'text-provider-storybook',
  'marko-playground': 'text-provider-marko',
}

function getIcon(provider: string): string {
  return providerIcons[provider] || 'i-lucide:play'
}

function getColor(provider: string): string {
  return providerColors[provider] || 'text-fg-muted'
}

// Single vs multiple
const hasSingleLink = computed(() => props.links.length === 1)
const hasMultipleLinks = computed(() => props.links.length > 1)
const firstLink = computed(() => props.links[0])

useCommandPaletteContextCommands(
  computed((): CommandPaletteContextCommandInput[] =>
    props.links.map(link => ({
      id: `package-playground:${link.url}`,
      group: 'links',
      label: link.label,
      keywords: [link.providerName, $t('package.playgrounds.title')],
      iconClass: getIcon(link.provider),
      href: link.url,
    })),
  ),
)
</script>

<template>
  <CollapsibleSection
    v-if="links.length > 0"
    id="playgrounds"
    :title="$t('package.playgrounds.title')"
  >
    <div>
      <!-- Single link: direct button -->
      <TooltipApp v-if="hasSingleLink && firstLink" :text="firstLink.providerName" class="w-full">
        <a
          :href="firstLink.url"
          target="_blank"
          rel="noopener noreferrer"
          class="w-full flex items-center gap-2 px-3 py-2 text-sm font-mono bg-bg-muted border border-border rounded-md hover:border-border-hover hover:bg-bg-elevated focus-visible:outline-accent/70 transition-colors duration-200"
        >
          <span
            :class="[getIcon(firstLink.provider), getColor(firstLink.provider), 'w-4 h-4 shrink-0']"
            aria-hidden="true"
          />
          <span class="truncate text-fg-muted">{{ firstLink.label }}</span>
        </a>
      </TooltipApp>

      <MenuBase v-if="hasMultipleLinks" :label="$t('package.playgrounds.choose')">
        <template #trigger="{ props: trigger }">
          <ButtonBase v-bind="trigger" block class="w-full justify-between! gap-2 px-3">
            <span class="flex items-center gap-2 text-fg-muted">
              <span class="i-lucide:play w-4 h-4 shrink-0" aria-hidden="true" />
              {{ $t('package.playgrounds.choose') }} ({{ links.length }})
            </span>
            <span class="popup-chevron i-lucide:chevron-down text-fg-subtle" aria-hidden="true" />
          </ButtonBase>
        </template>
        <MenuItem v-for="link in links" :key="link.url" :to="link.url" :title="link.providerName">
          <span
            :class="[getIcon(link.provider), getColor(link.provider), 'w-4 h-4 shrink-0']"
            aria-hidden="true"
          />
          <span class="truncate">{{ link.label }}</span>
        </MenuItem>
      </MenuBase>
    </div>
  </CollapsibleSection>
</template>
