<script setup lang="ts">
import type { PypiStats } from '#shared/types/pypi-stats'

defineProps<{ stats: PypiStats }>()
const { locale } = useI18n()
</script>

<template>
  <time
    :datetime="new Date(stats.refreshedAt).toISOString()"
    :class="{ 'text-fg font-medium': stats.stale }"
  >
    <template v-if="stats.stale">{{ $t('pypi_stats.stale') }} · </template>
    {{
      $t('pypi_stats.refresh', {
        date: new Date(stats.refreshedAt).toLocaleString(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'UTC',
        }),
      })
    }}
  </time>
</template>
