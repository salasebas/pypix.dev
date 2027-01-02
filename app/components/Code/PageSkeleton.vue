<script setup lang="ts">
const props = defineProps<{
  filePath?: string | null
}>()

const isFile = computed(
  () =>
    /\.[^./]+$/.test(props.filePath ?? '') && !/\.(?:dist|egg)-info$/.test(props.filePath ?? ''),
)

const nameWidths = ['w-16', 'w-24', 'w-20', 'w-28', 'w-14', 'w-32', 'w-24', 'w-40']
</script>

<template>
  <div
    class="w-full container flex-1 min-h-0 overflow-hidden grid grid-cols-[18rem_1fr] max-lg:grid-cols-[16rem_1fr] max-md:grid-cols-[1fr] border-border border-x px-0 mx-auto"
    role="status"
    aria-busy="true"
    :aria-label="$t('code.loading_tree')"
    dir="ltr"
  >
    <aside
      class="w-64 lg:w-72 hidden md:block h-[calc(100vh-10.5rem)] shrink-0 self-start bg-bg-subtle border-ie border-border overflow-hidden py-2"
    >
      <div
        v-for="n in 16"
        :key="n"
        class="h-9 pe-4 flex items-center gap-2"
        :class="n <= 5 ? 'ps-3' : 'ps-8'"
      >
        <SkeletonInline v-if="n <= 5" class="size-3.5 rounded-sm shrink-0" />
        <SkeletonInline class="size-3.5 rounded-sm shrink-0" />
        <SkeletonBlock class="h-3.5 rounded-sm" :class="nameWidths[n % nameWidths.length]" />
      </div>
    </aside>

    <section class="min-w-0 min-h-0 flex flex-col overflow-hidden">
      <div
        data-testid="code-skeleton-header"
        class="shrink-0 flex items-center h-11 max-md:(h-20 flex-col items-start) bg-bg-subtle border-b border-border px-2 py-1"
      >
        <div class="flex-1 flex items-center w-full">
          <SkeletonBlock v-if="filePath" class="h-4 w-44 rounded-sm" />
        </div>
        <div class="md:hidden w-full border-t border-border pt-1">
          <SkeletonBlock class="h-8 w-8 rounded-md" />
        </div>
        <SkeletonBlock class="max-xl:hidden h-8 w-10 rounded-md" />
      </div>

      <CodeSkeletonLoader v-if="isFile" class="flex-1 min-h-0" />
      <div v-else data-testid="code-skeleton-listing">
        <div
          v-for="n in 16"
          :key="n"
          class="h-[2.3125rem] px-4 flex items-center gap-2 border-b border-border"
        >
          <SkeletonInline class="size-3.5 rounded-sm shrink-0" />
          <SkeletonBlock class="h-3.5 rounded-sm" :class="nameWidths[n % nameWidths.length]" />
          <SkeletonInline class="ms-auto h-3 w-12 rounded-sm" />
        </div>
      </div>
    </section>
  </div>
</template>
