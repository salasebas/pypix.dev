<script setup lang="ts">
const { packages = [], emptyDescription = 'Compare PyPI releases side-by-side' } = defineProps<{
  packages?: string | string[]
  emptyDescription?: string
}>()

const ACCENT_COLORS = [
  '#60a5fa',
  '#f472b6',
  '#34d399',
  '#fbbf24',
  '#a78bfa',
  '#fb923c',
  '#22d3ee',
  '#e879f9',
  '#4ade80',
  '#f87171',
  '#38bdf8',
  '#facc15',
]

// Tier thresholds
const FULL_MAX = 4
const COMPACT_MAX = 6
const GRID_MAX = 12
const SUMMARY_TOP_COUNT = 3

const displayPackages = computed(() => {
  const raw = packages
  return (typeof raw === 'string' ? raw.split(',') : raw).map(p => p.trim()).filter(Boolean)
})

type LayoutTier = 'full' | 'compact' | 'grid' | 'summary'
const layoutTier = computed<LayoutTier>(() => {
  const count = displayPackages.value.length
  if (count <= FULL_MAX) return 'full'
  if (count <= COMPACT_MAX) return 'compact'
  if (count <= GRID_MAX) return 'grid'
  return 'summary'
})

const stats = computed(() =>
  displayPackages.value.map((name, index) => ({
    name,
    color: ACCENT_COLORS[index % ACCENT_COLORS.length],
  })),
)

const summaryTopNames = computed(() => displayPackages.value.slice(0, SUMMARY_TOP_COUNT))
const summaryRemainder = computed(() =>
  Math.max(0, displayPackages.value.length - SUMMARY_TOP_COUNT),
)
</script>

<template>
  <OgLayout>
    <div class="px-15 py-12 flex flex-col justify-center gap-10 h-full">
      <OgBrand :height="48" />

      <div class="flex items-baseline gap-3">
        <h1 class="text-7xl font-mono tracking-tighter leading-none">
          <span class="opacity-50">./</span>compare
        </h1>
      </div>

      <!-- Empty state -->
      <div v-if="displayPackages.length === 0" class="text-4xl text-fg-muted">
        {{ emptyDescription }}
      </div>

      <div
        v-else-if="layoutTier === 'full' || layoutTier === 'compact'"
        class="flex flex-col gap-3"
      >
        <span
          v-for="pkg in stats"
          :key="pkg.name"
          class="font-mono font-semibold tracking-tight"
          :class="layoutTier === 'full' ? 'text-4xl' : 'text-2xl'"
          :style="{
            color: pkg.color,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }"
        >
          {{ pkg.name }}
        </span>
      </div>

      <!-- GRID layout (7-12 packages): flex-wrap grid -->
      <div
        v-else-if="layoutTier === 'grid'"
        :style="{
          display: 'flex',
          flexWrap: 'wrap',
          rowGap: 24,
          columnGap: 40,
        }"
      >
        <span
          v-for="pkg in stats"
          :key="pkg.name"
          :style="{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            width: '220px',
          }"
        >
          <span
            class="font-semibold tracking-tight font-mono"
            :style="{
              fontSize: '18px',
              maxWidth: '220px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: pkg.color,
            }"
            >{{ pkg.name }}</span
          >
        </span>
      </div>

      <!-- SUMMARY layout (13+ packages): package count + top names -->
      <div v-else class="flex flex-col gap-3">
        <div class="text-2xl text-fg-muted">
          <span class="text-4xl font-bold text-fg">{{ displayPackages.length }}</span>
          packages
        </div>
        <div :style="{ display: 'flex', alignItems: 'baseline', gap: 8, whiteSpace: 'nowrap' }">
          <span
            v-for="(name, i) in summaryTopNames"
            :key="name"
            class="text-xl font-semibold font-mono"
            :style="{
              color: ACCENT_COLORS[i % ACCENT_COLORS.length],
              maxWidth: '280px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flexShrink: 1,
            }"
            >{{ name }}{{ i < summaryTopNames.length - 1 ? ',' : '' }}</span
          >
          <span v-if="summaryRemainder > 0" class="text-xl text-fg-subtle">
            +{{ summaryRemainder }} more
          </span>
        </div>
      </div>
    </div>
  </OgLayout>
</template>
