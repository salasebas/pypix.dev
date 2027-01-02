<script setup lang="ts">
import type { PypiStats } from '#shared/types/pypi-stats'

const props = defineProps<{ name: string }>()
const compactNumber = useCompactNumberFormatter()

const marker = shallowRef<{ status: string; reason?: string | null } | null>()
const stats = shallowRef<PypiStats | null>()
const weekly = computed(() =>
  stats.value?.series === 'recent' ? stats.value.data.last_week : undefined,
)

onMounted(() => {
  $fetch(`/api/pypi/status/${props.name}`, { retry: 0 })
    .then(({ status }) => (marker.value = status))
    .catch(() => (marker.value = null))
  $fetch<PypiStats>(`/api/pypi/stats/${props.name}/recent`, { retry: 0 })
    .then(recent => (stats.value = recent))
    .catch(() => (stats.value = null))
})
</script>

<template>
  <tr class="border-t border-border align-top">
    <th scope="row" class="py-3 text-start font-normal">
      <LinkBase :to="packageRoute(name)">{{ name }}</LinkBase>
    </th>
    <td class="py-3 ps-3">
      <span
        v-if="marker"
        class="font-mono whitespace-nowrap"
        :class="{ 'bg-amber-400/20 px-2 py-0.5 rounded-xl': marker.status !== 'active' }"
        >{{ marker.status }}</span
      >
      <span v-else class="text-fg-muted">{{
        marker === undefined ? '…' : $t('pypi_overview.unknown')
      }}</span>
      <p v-if="marker?.reason" class="mt-1 text-xs text-fg-muted" dir="auto">
        {{ marker.reason }}
      </p>
    </td>
    <td class="py-3 ps-3 text-end tabular-nums">
      <span v-if="weekly !== undefined" class="font-mono">{{ compactNumber.format(weekly) }}</span>
      <span v-else class="text-fg-muted">{{
        stats === undefined ? '…' : $t('pypi_overview.unknown')
      }}</span>
      <PypiStatsRefresh v-if="stats?.stale" :stats class="block mt-1 text-xs" />
    </td>
  </tr>
</template>
