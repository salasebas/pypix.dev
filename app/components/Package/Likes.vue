<script lang="ts" setup>
import type { PackageLikes } from '#shared/types/social'

const props = defineProps<{
  packageName: string
}>()

const hasPackageName = computed(() => props.packageName.trim().length > 0)
const compactNumberFormatter = useCompactNumberFormatter()

const {
  data: likesData,
  status: likeStatus,
  execute: fetchLikes,
} = useFetch<PackageLikes>(() => `/api/social/likes/${props.packageName}`, {
  default: () => ({
    totalLikes: 0,
    topLikedRank: null,
  }),
  server: false,
  immediate: false,
})

watch(
  hasPackageName,
  shouldFetch => {
    if (shouldFetch) fetchLikes()
  },
  { immediate: true },
)
const isLoadingLikeData = computed(
  () => likeStatus.value === 'pending' || likeStatus.value === 'idle',
)
const topLikedRank = computed(() => likesData.value?.topLikedRank ?? null)
const topLikedBadgeLabel = computed(() =>
  topLikedRank.value == null
    ? ''
    : $t('package.likes.top_rank_link_label', { rank: topLikedRank.value }),
)
</script>

<template>
  <div v-if="hasPackageName" class="relative inline-flex items-center">
    <span class="inline-flex items-center gap-1.5 font-mono text-sm">
      <span class="i-lucide-heart w-4 h-4" aria-hidden="true" />
      <span class="sr-only">{{ $t('profile.likes') }}</span>
      <span
        v-if="isLoadingLikeData"
        class="i-svg-spinners:ring-resize w-3 h-3 my-0.5"
        aria-hidden="true"
      />
      <span v-else>{{ compactNumberFormatter.format(likesData?.totalLikes ?? 0) }}</span>
    </span>

    <TooltipApp
      v-if="topLikedRank != null"
      :text="$t('package.likes.top_rank_tooltip', { rank: topLikedRank })"
      position="left"
      :offset="8"
      strategy="fixed"
      class="top-liked-badge-anchor"
    >
      <NuxtLink
        :to="{ name: 'leaderboard-likes' }"
        :aria-label="topLikedBadgeLabel"
        data-testid="top-liked-badge"
        class="top-liked-badge"
      >
        <span>{{ $t('package.likes.top_rank_label', { rank: topLikedRank }) }}</span>
      </NuxtLink>
    </TooltipApp>
  </div>
</template>

<style scoped>
.top-liked-badge-anchor {
  position: absolute;
  inset-inline-end: -0.5rem;
  top: -0.4rem;
  z-index: 1;
}

.top-liked-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  padding: 0.125rem 0.375rem;
  border: 1px solid var(--bg);
  border-radius: 9999px;
  background: var(--accent);
  color: var(--bg);
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1;
  text-decoration: none;
  box-shadow: 0 2px 6px color-mix(in oklab, var(--accent) 14%, transparent);
  transition: box-shadow 160ms ease;
}

.top-liked-badge:hover {
  box-shadow: 0 4px 10px color-mix(in oklab, var(--accent) 18%, transparent);
}

.top-liked-badge:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 2px;
}
</style>
