<script setup lang="ts">
import { normalizePypiName } from '#shared/utils/pypi'
import type { StatsPeriod } from '#shared/utils/pypi-stats'

const props = defineProps<{ name: string; days: StatsPeriod }>()
const { t, n } = useI18n()
const site = useSiteConfig()
const { copied, copy, text } = useClipboard({ copiedDuring: 2000 })

const theme = shallowRef<'light' | 'dark'>('light')
const themes = computed(
  () =>
    [
      { value: 'light', label: t('settings.theme_light') },
      { value: 'dark', label: t('settings.theme_dark') },
    ] as const,
)
const project = computed(() => normalizePypiName(props.name))
const alt = computed(() => t('pypi_stats.embed_alt', { name: project.value, days: n(props.days) }))
const src = computed(
  () => `/api/pypi/stats/${project.value}/chart.svg?days=${props.days}&theme=${theme.value}`,
)
const markdown = computed(
  () => `[![${alt.value}](${site.url}${src.value})](${site.url}/package/${project.value})`,
)
const isCopied = computed(() => copied.value && text.value === markdown.value)
</script>

<template>
  <Disclosure class="border-t border-border mbs-2" :title="t('pypi_stats.embed')">
    <div class="flex flex-col gap-3 pb-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs text-fg-muted">{{ t('pypi_stats.embed_hint') }}</p>
        <SegmentedControl
          v-model="theme"
          :label="t('pypi_stats.embed_background')"
          :options="themes"
        />
      </div>
      <img :src :alt width="480" height="200" class="max-w-full h-auto" />
      <pre
        class="overflow-x-auto p-3 text-xs bg-bg-subtle border border-border rounded-md"
        tabindex="0"
        dir="ltr"
      ><code>{{ markdown }}</code></pre>
      <ButtonBase
        class="self-start min-h-11 sm:min-h-8"
        size="sm"
        :classicon="isCopied ? 'i-lucide:check' : 'i-lucide:copy'"
        @click="copy(markdown)"
      >
        <span aria-live="polite">{{
          isCopied ? t('common.copied') : t('pypi_stats.embed_copy')
        }}</span>
      </ButtonBase>
    </div>
  </Disclosure>
</template>
