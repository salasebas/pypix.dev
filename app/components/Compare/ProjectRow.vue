<script setup lang="ts">
import type { PypiStats } from '#shared/types/pypi-stats'

const props = defineProps<{ name: string; version?: string }>()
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
  <li class="p-3 sm:px-4">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
      <LinkBase
        :to="packageRoute(name, version)"
        class="min-w-0 text-sm [overflow-wrap:anywhere]"
        >{{ name }}</LinkBase
      >
      <span
        v-if="marker?.status"
        class="font-mono whitespace-nowrap"
        :class="{ 'bg-amber-400/20 text-fg px-2 rounded-xl': marker.status !== 'active' }"
        >{{ marker.status }}</span
      >
      <span v-else>{{ marker === undefined ? '…' : $t('compare.projects.status_unknown') }}</span>
      <i18n-t
        v-if="weekly !== undefined"
        keypath="compare.projects.weekly"
        tag="span"
        scope="global"
        class="ms-auto whitespace-nowrap"
      >
        <template #count>
          <span class="font-mono text-sm text-fg tabular-nums">{{
            compactNumber.format(weekly)
          }}</span>
        </template>
      </i18n-t>
      <span v-else-if="stats === undefined" key="loading" class="ms-auto">…</span>
      <span v-else key="unknown" class="ms-auto">{{
        $t('compare.projects.downloads_unknown')
      }}</span>
    </div>
    <div class="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <slot />
      <div
        v-if="marker?.reason || stats?.stale"
        class="min-w-0 flex-1 basis-48 text-xs text-fg-muted text-pretty [overflow-wrap:anywhere]"
      >
        <p v-if="marker?.reason" dir="auto">{{ marker.reason }}</p>
        <PypiStatsRefresh v-if="stats?.stale" :stats />
      </div>
    </div>
  </li>
</template>
