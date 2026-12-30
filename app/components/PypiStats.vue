<script setup lang="ts">
import type { PypiStats } from '#shared/types/pypi-stats'

const props = defineProps<{ name: string }>()
const { t } = useI18n()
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
  if (status.value === 'idle') execute()
})
</script>

<template>
  <section
    id="downloads"
    class="border-t border-border text-sm tabular-nums [overflow-wrap:anywhere]"
  >
    <div class="flex flex-wrap items-center justify-between gap-x-3">
      <h2 class="text-base font-semibold tracking-tight">{{ t('pypi_stats.title', { name }) }}</h2>
      <LinkBase
        class="min-h-11 text-xs font-mono"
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
        <dl class="grid gap-x-2 gap-y-1 py-1">
          <div
            v-for="(label, period) in periods"
            :key="period"
            class="flex justify-between items-baseline"
          >
            <dt class="text-xs text-fg-muted uppercase tracking-wider">{{ label }}</dt>
            <dd class="font-mono font-medium tracking-tight">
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
    <PypiStatsTrends :name />
  </section>
</template>

<style scoped>
section {
  container-type: inline-size;
}

dd {
  font-size: 1rem;
}

@container (min-width: 20rem) {
  dl {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  dl > div {
    display: block;
  }

  dd {
    font-size: clamp(0.75rem, 3.85cqi, 1.3125rem);
  }
}
</style>
