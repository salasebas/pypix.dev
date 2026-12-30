<script setup lang="ts">
import type { PypiStats } from '#shared/types/pypi-stats'

const props = defineProps<{ name: string }>()
const { t } = useI18n()
const opened = shallowRef(false)
const trends = useTemplateRef<HTMLDetailsElement>('trends')
const periods = computed(() => ({
  last_day: t('pypi_stats.day'),
  last_week: t('pypi_stats.week'),
  last_month: t('pypi_stats.month'),
}))
const { data, status, execute } = useFetch<PypiStats>(
  `/api/pypi/stats/${encodeURIComponent(props.name)}/recent`,
  { server: false, immediate: false, retry: 0 },
)
onMounted(() => {
  opened.value = !!trends.value?.open
  execute()
})
</script>

<template>
  <section
    id="downloads"
    class="border-t border-border text-sm tabular-nums [overflow-wrap:anywhere]"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-3">
      <h2 class="font-medium">{{ t('pypi_stats.title', { name }) }}</h2>
      <LinkBase
        class="min-h-11 text-xs"
        :to="`https://pypistats.org/packages/${encodeURIComponent(name)}`"
      >
        PyPI Stats
      </LinkBase>
    </div>
    <div role="status">
      <div v-if="status === 'error'" class="flex flex-wrap items-center gap-2">
        {{ t('pypi_stats.unavailable') }}
        <ButtonBase size="sm" class="min-h-11 sm:min-h-8" @click="execute()">{{
          t('common.retry')
        }}</ButtonBase>
      </div>
      <template v-else>
        <dl class="grid sm:grid-cols-3 gap-x-4 gap-y-1">
          <div
            v-for="(label, period) in periods"
            :key="period"
            class="flex justify-between items-baseline sm:block"
          >
            <dt class="text-xs text-fg-muted uppercase tracking-wider">{{ label }}</dt>
            <dd class="font-mono text-base">
              {{ data?.series === 'recent' ? $n(data.data[period]) : '…' }}
            </dd>
          </div>
        </dl>
        <div class="text-xs py-1 text-fg-muted">
          <PypiStatsRefresh v-if="data" :stats="data" />
          <span v-else>{{ t('common.loading') }}…</span>
        </div>
      </template>
    </div>
    <p class="text-xs text-fg-muted text-pretty">{{ t('pypi_stats.note') }}</p>
    <details ref="trends" @toggle.once="opened = true">
      <summary class="cursor-pointer min-h-11 py-3 text-fg-muted active:text-accent">
        {{ t('pypi_stats.trends') }}
      </summary>
      <LazyPypiStatsTrends v-if="opened" :name />
    </details>
  </section>
</template>

<style scoped>
@media (hover: hover) and (pointer: fine) {
  summary:hover {
    color: var(--fg);
  }
}
</style>
