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
        class="min-h-11 text-xs"
        :to="`https://pypistats.org/packages/${encodeURIComponent(name)}`"
      >
        PyPI Stats
      </LinkBase>
    </div>
    <div role="status" class="totals" :class="{ invisible: status === 'error' }">
      <dl class="grid">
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
      <p class="text-xs text-fg-muted">
        <PypiStatsRefresh v-if="data" :stats="data" />
        <span v-else>{{ t('common.loading') }}…</span>
      </p>
    </div>
    <p class="text-xs text-fg-muted text-pretty">{{ t('pypi_stats.note') }}</p>
    <PypiStatsTrends :name @retry="status === 'error' && execute()" />
  </section>
</template>

<style scoped>
section {
  container-type: inline-size;
  padding-block-start: 0.75rem;
}

.totals {
  margin-block: 0.75rem 0.25rem;
}

dl {
  gap: 0.75rem 1.5rem;
  margin-block-end: 1.25rem;
}

dd {
  font-size: 1rem;
}

@container (min-width: 20rem) {
  dl {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  dl > div {
    display: grid;
    gap: 0.25rem;
  }

  dd {
    font-size: clamp(0.75rem, 3.85cqi, 1.3125rem);
  }
}
</style>
