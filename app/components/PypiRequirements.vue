<script setup lang="ts">
import type { PypiRelease } from '#shared/types/pypi-release'

const props = defineProps<{
  release: Pick<PypiRelease, 'requirements' | 'extras'>
}>()

const requirements = computed(() => [
  {
    title: $t('pypi_release.direct'),
    items: props.release.requirements?.filter(item => !item.optional),
  },
  {
    title: $t('pypi_release.optional'),
    items: props.release.requirements?.filter(item => item.optional),
  },
])
</script>

<template>
  <div class="space-y-3 [overflow-wrap:anywhere]">
    <div v-if="release.extras.length">
      <h3 class="text-fg-muted">{{ $t('pypi_release.extras') }}</h3>
      <code dir="ltr" translate="no">{{ release.extras.join(', ') }}</code>
    </div>
    <p v-if="!release.requirements">{{ $t('pypi_release.unavailable') }}</p>
    <template v-else>
      <div v-for="group in requirements" :key="group.title">
        <h3 class="text-fg-muted">{{ group.title }}</h3>
        <ul v-if="group.items?.length" dir="ltr" translate="no" class="font-mono text-xs leading-6">
          <li v-for="(item, index) in group.items" :key="index">
            <LinkBase v-if="item.name" :to="packageRoute(item.name)" class="max-w-full">{{
              item.raw
            }}</LinkBase>
            <template v-else>{{ item.raw }}</template>
          </li>
        </ul>
        <p v-else>{{ $t('pypi_release.none') }}</p>
      </div>
    </template>
  </div>
</template>
