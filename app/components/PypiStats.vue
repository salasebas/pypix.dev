<script setup lang="ts">
import type { PypiStats } from '#shared/types/pypi-stats'

const props = defineProps<{ name: string; trends?: boolean }>()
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
    class="text-sm tabular-nums [overflow-wrap:anywhere]"
    :class="{ 'border-t border-border pt-3': !trends }"
  >
    <div
      class="flex flex-wrap items-center justify-between gap-x-3"
      :class="{ 'sm:-mt-2.5': trends }"
    >
      <h2 class="text-base font-semibold tracking-tight">{{ t('pypi_stats.title', { name }) }}</h2>
      <LinkBase
        class="min-h-11 text-xs"
        :to="`https://pypistats.org/packages/${encodeURIComponent(name)}`"
      >
        PyPI Stats
      </LinkBase>
    </div>
    <div role="status" class="totals" :class="{ invisible: trends && status === 'error' }">
      <dl class="grid">
        <div
          v-for="(label, period) in periods"
          :key="period"
          class="flex justify-between items-baseline"
        >
          <dt class="text-xs text-fg-muted uppercase tracking-wider">{{ label }}</dt>
          <dd class="font-mono font-medium tracking-tight">
            {{ data?.series === 'recent' ? $n(data.data[period]) : status === 'error' ? '—' : '…' }}
          </dd>
        </div>
      </dl>
      <div
        class="flex flex-wrap items-center gap-2 text-xs text-fg-muted"
        :class="{ 'min-h-11 sm:min-h-8': !trends }"
      >
        <template v-if="!trends && status === 'error'">
          {{ t('pypi_stats.unavailable') }}
          <ButtonBase size="sm" class="min-h-11 sm:min-h-8" @click="execute()">{{
            t('common.retry')
          }}</ButtonBase>
        </template>
        <PypiStatsRefresh v-else-if="data" :stats="data" />
        <span v-else>{{ t('common.loading') }}</span>
      </div>
    </div>
    <p class="text-xs text-fg-muted text-pretty">{{ t('pypi_stats.note') }}</p>
    <PypiStatsTrends v-if="trends" :name @retry="status === 'error' && execute()" />
    <slot />
  </section>
</template>

<style scoped>
section {
  container-type: inline-size;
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
