<script setup lang="ts">
const lineClasses = [
  'w-44',
  'w-52',
  'ms-8 w-16',
  'ms-8 w-24',
  'ms-8 w-20',
  'w-4',
  '',
  'w-48',
  'w-64',
  'w-56',
  '',
  'w-40',
  'ms-8 w-52',
  'ms-8 w-36',
  'ms-16 w-44',
  'ms-16 w-32',
  'ms-8 w-28',
  '',
  'w-36',
  'ms-8 w-48',
  'ms-8 w-40',
  'ms-16 w-36',
  'ms-8 w-24',
  'ms-8 w-44',
]
</script>

<template>
  <div
    class="flex h-full min-h-0 overflow-hidden"
    role="status"
    aria-busy="true"
    :aria-label="$t('common.loading')"
  >
    <div class="shrink-0 bg-bg-subtle border-ie border-border w-14">
      <div v-for="n in lineClasses.length" :key="n" class="px-3 h-6 flex items-center justify-end">
        <SkeletonInline class="h-3 rounded-sm" :class="n < 10 ? 'w-2' : 'w-4'" />
      </div>
    </div>
    <div class="flex-1 min-w-0 overflow-hidden px-4">
      <div v-for="(line, index) in lineClasses" :key="index" class="h-6 flex items-center">
        <SkeletonBlock v-if="line" class="h-3.5 rounded-sm" :class="line" />
      </div>
    </div>
  </div>
</template>
