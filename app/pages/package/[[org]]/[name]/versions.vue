<script setup lang="ts">
import { WindowVirtualizer } from 'virtua/vue'
import type { SlimPackument } from '#shared/types/npm-registry'
import { validRange } from 'semver'
import {
  buildVersionToTagsMap,
  buildTaggedVersionRows,
  compareTagRows,
  compareVersionGroupKeys,
  filterVersions,
  getVersionGroupKey,
  getVersionGroupLabel,
} from '~/utils/versions'

definePageMeta({
  name: 'package-versions',
})

interface NpmWebsiteVersionDownload {
  version: string
  downloads: number
}

/** Number of flat items (headers + version rows) to render statically during SSR */
const SSR_COUNT = 20

const route = useRoute('package-versions')

const packageName = computed(() => {
  const { org, name } = route.params
  return org ? `${org}/${name}` : name
})
const orgName = computed(() => route.params.org?.replace('@', '') ?? null)

const props = defineProps<{ pkg: SlimPackument | undefined }>()
const distTags = computed(() => props.pkg?.['dist-tags'] ?? {})
const versionStrings = computed(() => Object.keys(props.pkg?.versions ?? {}))
const versionTimes = computed(() => props.pkg?.time ?? {})

const packageVersions = computed<NpmWebsiteVersionDownload[]>(() => [])

const numberFormatter = useNumberFormatter()
const { t } = useI18n()
const versionDownloadsMap = computed(
  () => new Map(packageVersions.value.map(({ version, downloads }) => [version, downloads])),
)

function getVersionDownloads(version: string): number | undefined {
  return versionDownloadsMap.value.get(version)
}

function getGroupDownloads(versions: string[]): number | undefined {
  let total = 0
  let hasValue = false

  for (const version of versions) {
    const downloads = getVersionDownloads(version)
    if (downloads === undefined) continue
    total += downloads
    hasValue = true
  }

  return hasValue ? total : undefined
}

const groupDownloadsMap = computed(() => {
  const map = new Map<string, number>()
  for (const group of versionGroups.value) {
    const downloads = getGroupDownloads(group.versions)
    if (downloads !== undefined) {
      map.set(group.groupKey, downloads)
    }
  }
  return map
})

function getDownloadsAriaLabel(downloads: number): string {
  return `${numberFormatter.value.format(downloads)} ${t('package.downloads.title')}`
}

const fullVersionMap = computed(() => new Map(Object.entries(props.pkg?.versions ?? {})))

// ─── Derived data ─────────────────────────────────────────────────────────────

const versionToTagsMap = computed(() => buildVersionToTagsMap(distTags.value))

const tagRows = computed(() => buildTaggedVersionRows(distTags.value))
const latestTagRow = computed(() => tagRows.value.find(r => r.tags.includes('latest')) ?? null)
const otherTagRows = computed(() =>
  tagRows.value
    .filter(r => !r.tags.includes('latest'))
    .sort((rowA, rowB) => compareTagRows(rowA, rowB, versionTimes.value)),
)

function getVersionTime(version: string | undefined): string | undefined {
  return version ? versionTimes.value[version] : undefined
}

// ─── Version groups ───────────────────────────────────────────────────────────

const expandedGroups = ref(new Set<string>())
const openingGroups = ref(new Set<string>())

const versionGroups = computed(() => {
  const byKey = new Map<string, string[]>()
  for (const v of versionStrings.value) {
    const key = getVersionGroupKey(v)
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key)!.push(v)
  }

  return Array.from(byKey.keys())
    .sort(compareVersionGroupKeys)
    .map(groupKey => ({
      groupKey,
      label: getVersionGroupLabel(groupKey),
      versions: byKey
        .get(groupKey)!
        .sort((a, b) => (versionTimes.value[b] ?? '').localeCompare(versionTimes.value[a] ?? '')),
    }))
})

const deprecatedGroupKeys = computed(() => {
  const result = new Set<string>()
  for (const group of versionGroups.value) {
    if (group.versions.every(v => !!fullVersionMap.value.get(v)?.deprecated))
      result.add(group.groupKey)
  }
  return result
})

function toggleGroup(groupKey: string) {
  if (expandedGroups.value.has(groupKey)) {
    expandedGroups.value.delete(groupKey)
    openingGroups.value.delete(groupKey)
  } else {
    expandedGroups.value.add(groupKey)
    if (!isFilterActive.value) openingGroups.value.add(groupKey)
  }
}

// ─── Version filter ───────────────────────────────────────────────────────────

const versionFilterInput = ref('')
const versionFilter = refDebounced(versionFilterInput, 100)
const isFilterActive = computed(() => versionFilter.value.trim() !== '')
const isInvalidRange = computed(
  () => isFilterActive.value && validRange(versionFilter.value.trim()) === null,
)

const filteredVersionSet = computed(() => {
  const trimmed = versionFilter.value.trim()
  if (!trimmed) return null
  // Try semver range first (e.g. "^2.0.0", ">=1 <3")
  if (validRange(trimmed)) {
    return filterVersions(versionStrings.value, trimmed)
  }
  // Fallback: substring match (e.g. "2.4", "beta")
  const lower = trimmed.toLowerCase()
  return new Set(versionStrings.value.filter(v => v.toLowerCase().includes(lower)))
})

const filteredGroups = computed(() => {
  if (!isFilterActive.value || !filteredVersionSet.value) return versionGroups.value
  return versionGroups.value
    .map(group =>
      Object.assign({}, group, {
        versions: group.versions.filter(v => filteredVersionSet.value!.has(v)),
      }),
    )
    .filter(group => group.versions.length > 0)
})

// ─── Flat list for virtual rendering ──────────────────────────────────────────

const ANIMATED_ROWS = 50
const ROW_HEIGHT = 41

interface HistoryItem {
  key: string
  group?: (typeof versionGroups.value)[number]
  versions: string[]
}

function isGroupOpen(groupKey: string) {
  return expandedGroups.value.has(groupKey) || isFilterActive.value
}

const historyItems = computed<HistoryItem[]>(() => {
  const items: HistoryItem[] = []
  for (const group of filteredGroups.value) {
    const { groupKey, versions } = group
    items.push({ key: `group:${groupKey}`, group, versions: versions.slice(0, ANIMATED_ROWS) })
    if (isGroupOpen(groupKey) && !openingGroups.value.has(groupKey)) {
      for (const version of versions.slice(ANIMATED_ROWS)) {
        items.push({ key: `version:${version}`, versions: [version] })
      }
    }
  }
  return items
})

// TODO(atriiy): implement changelog side panel
// Show GitHub release notes or parsed CHANGELOG.md content per version
</script>

<template>
  <main class="flex-1 flex flex-col">
    <!-- Header -->
    <header class="border-b border-border bg-bg sticky top-14 z-20">
      <div class="container py-3 flex items-center justify-between gap-4">
        <div class="flex items-center gap-2 min-w-0">
          <NuxtLink
            :to="
              packageRoute(
                packageName,
                typeof route.query.version === 'string' ? route.query.version : null,
              )
            "
            class="text-lg font-medium hover:text-fg-muted transition-colors min-w-0 truncate"
            :title="packageName"
            dir="ltr"
          >
            <span v-if="orgName" class="text-fg-muted">@{{ orgName }}/</span
            >{{ orgName ? packageName.replace(`@${orgName}/`, '') : packageName }}
          </NuxtLink>
          <span class="text-fg-subtle shrink-0">/</span>
          <h1 class="text-sm text-fg-muted shrink-0">{{ $t('package.versions.page_title') }}</h1>
        </div>
        <div class="relative">
          <InputBase
            v-model="versionFilterInput"
            type="text"
            :placeholder="$t('package.versions.filter_placeholder')"
            :aria-label="$t('package.versions.filter_placeholder')"
            :aria-invalid="isInvalidRange ? 'true' : undefined"
            :aria-describedby="isInvalidRange ? 'version-filter-error' : undefined"
            autocomplete="off"
            size="sm"
            class="w-36 sm:w-64"
            :class="isInvalidRange ? 'pe-7 !border-red-500' : ''"
          />
          <Transition
            enter-active-class="transition-all duration-150"
            enter-from-class="opacity-0 scale-60"
            leave-active-class="transition-all duration-150"
            leave-to-class="opacity-0 scale-60"
          >
            <TooltipApp
              v-if="isInvalidRange"
              :text="$t('package.versions.filter_invalid')"
              position="bottom"
              class="absolute end-0 inset-y-0 flex items-center pe-2"
            >
              <span
                id="version-filter-error"
                class="i-lucide:circle-alert w-3.5 h-3.5 text-red-500 block"
                role="img"
                :aria-label="$t('package.versions.filter_invalid')"
              />
            </TooltipApp>
          </Transition>
        </div>
      </div>
    </header>

    <!-- Content -->
    <div class="container w-full py-8 space-y-8">
      <!-- ── Current Tags ───────────────────────────────────────────────────── -->
      <section class="space-y-3">
        <h2 class="text-xs text-fg-subtle uppercase tracking-wider px-4 sm:px-6 ps-1">
          {{ $t('package.versions.current_tags') }}
        </h2>

        <!-- Latest — featured card -->
        <div
          v-if="latestTagRow"
          class="border-y sm:rounded-lg sm:border border-accent/40 bg-accent/5 px-4 py-4 relative flex items-center justify-between gap-4 hover:bg-accent/8 transition-colors"
        >
          <!-- Left: tags + version + deprecated -->
          <div>
            <div class="flex items-center gap-2 mb-1.5 flex-wrap">
              <span class="text-3xs font-bold uppercase tracking-widest text-accent">latest</span>
              <span
                v-for="tag in latestTagRow!.tags.filter(t => t !== 'latest')"
                :key="tag"
                class="text-3xs font-semibold uppercase tracking-wide text-fg-subtle"
                :title="tag"
                >{{ tag }}</span
              >
              <span
                v-if="fullVersionMap?.get(latestTagRow!.version)?.deprecated"
                class="text-3xs font-medium text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/30 px-1.5 py-0.5 rounded"
                :title="fullVersionMap!.get(latestTagRow!.version)!.deprecated"
                >{{ $t('package.timeline.yanked') }}</span
              >
            </div>
            <div class="flex items-center gap-2">
              <LinkBase
                :to="packageRoute(packageName, latestTagRow!.version)"
                class="text-2xl font-semibold tracking-tight after:absolute after:inset-0 after:content-['']"
                :title="latestTagRow!.version"
                dir="ltr"
                >v{{ latestTagRow!.version }}</LinkBase
              >
              <ProvenanceBadge
                v-if="fullVersionMap?.get(latestTagRow!.version)?.hasProvenance"
                :package-name="packageName"
                :version="latestTagRow!.version"
                compact
                :linked="false"
                class="relative z-10"
              />
            </div>
          </div>
          <!-- Right: downloads + date -->
          <div class="flex items-center gap-4 shrink-0 relative z-10">
            <span
              v-if="getVersionDownloads(latestTagRow!.version)"
              class="w-28 grid grid-flow-col auto-cols-max items-center gap-1 text-xs text-fg-muted tabular-nums justify-end"
              :aria-label="getDownloadsAriaLabel(getVersionDownloads(latestTagRow!.version)!)"
              dir="ltr"
              :title="getDownloadsAriaLabel(getVersionDownloads(latestTagRow!.version)!)"
            >
              <span>{{ numberFormatter.format(getVersionDownloads(latestTagRow!.version)!) }}</span>
              <span class="i-lucide:chart-line" aria-hidden="true"></span>
            </span>
            <DateTime
              v-if="getVersionTime(latestTagRow!.version)"
              :datetime="getVersionTime(latestTagRow!.version)!"
              class="text-xs text-fg-subtle whitespace-nowrap w-24 text-end"
              year="numeric"
              month="short"
              day="numeric"
            />
          </div>
        </div>

        <!-- Other tags — compact list (hidden when only latest exists) -->
        <div
          v-if="otherTagRows.length > 0"
          class="border-y sm:rounded-lg sm:border border-border sm:overflow-hidden"
        >
          <div
            v-for="row in otherTagRows"
            :key="row.id"
            class="flex items-center gap-4 px-4 py-2.5 border-b border-border last:border-0 hover:bg-bg-subtle transition-colors relative"
          >
            <!-- Tag labels -->
            <div class="w-28 shrink-0 flex flex-wrap gap-x-1.5 gap-y-0.5">
              <span
                v-for="tag in row.tags"
                :key="tag"
                class="text-3xs font-semibold uppercase tracking-wide text-fg-subtle"
                :title="tag"
                >{{ tag }}</span
              >
            </div>

            <!-- Version + Provenance + Deprecated -->
            <div class="flex-1 min-w-0 flex items-center gap-2">
              <LinkBase
                :to="packageRoute(packageName, row.version)"
                class="text-sm after:absolute after:inset-0 after:content-['']"
                :title="row.version"
                dir="ltr"
              >
                v{{ row.version }}
              </LinkBase>
              <ProvenanceBadge
                v-if="fullVersionMap?.get(row.version)?.hasProvenance"
                :package-name="packageName"
                :version="row.version"
                compact
                :linked="false"
                class="relative z-10"
              />
              <span
                v-if="fullVersionMap?.get(row.version)?.deprecated"
                class="text-3xs font-medium text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/30 px-1.5 py-0.5 rounded relative z-10"
                :title="fullVersionMap!.get(row.version)!.deprecated"
                >{{ $t('package.timeline.yanked') }}</span
              >
            </div>

            <!-- Downloads -->
            <span
              v-if="getVersionDownloads(row.version)"
              class="w-28 grid grid-flow-col auto-cols-max items-center justify-end gap-1 text-xs text-fg-muted tabular-nums shrink-0 relative z-10"
              :aria-label="getDownloadsAriaLabel(getVersionDownloads(row.version)!)"
              dir="ltr"
              :title="getDownloadsAriaLabel(getVersionDownloads(row.version)!)"
            >
              <span>{{ numberFormatter.format(getVersionDownloads(row.version)!) }}</span>
              <span class="i-lucide:chart-line" aria-hidden="true"></span>
            </span>
            <span v-else class="w-28 shrink-0" />

            <!-- Date -->
            <div class="flex items-center gap-2 shrink-0 relative z-10">
              <DateTime
                v-if="getVersionTime(row.version)"
                :datetime="getVersionTime(row.version)!"
                class="text-xs text-fg-subtle hidden sm:block w-24 text-end"
                year="numeric"
                month="short"
                day="numeric"
              />
            </div>
          </div>
        </div>
      </section>

      <!-- ── Version History ───────────────────────────────────────────────── -->
      <section v-if="versionGroups.length > 0">
        <h2 class="text-xs text-fg-subtle uppercase tracking-wider mb-3 px-4 sm:px-6 ps-1">
          {{ $t('package.versions.page_title') }}
          <span class="ms-1 normal-case font-normal tracking-normal">
            ({{ versionStrings.length }})
          </span>
        </h2>

        <!-- No filter matches -->
        <div
          v-if="isFilterActive && filteredGroups.length === 0"
          class="px-1 py-4 text-sm text-fg-subtle"
          role="status"
          aria-live="polite"
        >
          {{ $t('package.versions.no_match_filter', { filter: versionFilter }) }}
        </div>

        <div
          v-else
          class="flex-1 min-w-0 self-start border-y sm:border border-border sm:rounded-lg sm:overflow-hidden"
        >
          <ClientOnly>
            <WindowVirtualizer :data="historyItems" :item-size="ROW_HEIGHT">
              <template #default="{ item, index }">
                <div :key="item.key" :class="{ 'border-t border-border': item.group && index > 0 }">
                  <!-- ── Group header ── -->
                  <button
                    v-if="item.group"
                    type="button"
                    class="flex items-center gap-3 px-4 py-2.5 w-full text-start cursor-pointer hover:bg-bg-subtle transition-colors"
                    :aria-expanded="isGroupOpen(item.group.groupKey)"
                    @click="toggleGroup(item.group.groupKey)"
                  >
                    <span class="w-4 h-4 flex items-center justify-center text-fg-subtle shrink-0">
                      <Transition name="icon-swap" mode="out-in">
                        <span
                          v-if="isFilterActive"
                          key="search"
                          class="i-lucide:funnel w-3 h-3"
                          aria-hidden="true"
                        />
                        <span
                          v-else
                          key="chevron"
                          class="i-lucide:chevron-right w-3 h-3 motion-safe:transition-transform motion-safe:duration-250 rtl-flip"
                          :class="expandedGroups.has(item.group.groupKey) ? 'rotate-90' : ''"
                          aria-hidden="true"
                        />
                      </Transition>
                    </span>
                    <span class="text-sm font-medium">{{ item.group.label }}</span>
                    <span
                      v-if="deprecatedGroupKeys.has(item.group.groupKey)"
                      class="text-3xs font-medium text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/30 px-1.5 py-0.5 rounded"
                      >{{ $t('package.timeline.yanked') }}</span
                    >
                    <span class="text-xs text-fg-subtle">({{ item.group.versions.length }})</span>
                    <span class="text-xs text-fg-muted" :title="item.group.versions[0]" dir="ltr"
                      >v{{ item.group.versions[0] }}</span
                    >
                    <span
                      v-if="groupDownloadsMap.has(item.group.groupKey)"
                      class="ms-auto w-28 grid grid-flow-col auto-cols-max items-center justify-end gap-1 text-xs text-fg-muted tabular-nums shrink-0"
                      :aria-label="
                        getDownloadsAriaLabel(groupDownloadsMap.get(item.group.groupKey)!)
                      "
                      dir="ltr"
                      :title="getDownloadsAriaLabel(groupDownloadsMap.get(item.group.groupKey)!)"
                    >
                      <span>{{
                        numberFormatter.format(groupDownloadsMap.get(item.group.groupKey)!)
                      }}</span>
                      <span class="i-lucide:chart-line" aria-hidden="true"></span>
                    </span>
                    <span v-else class="ms-auto w-28 shrink-0" />
                    <span class="flex items-center gap-3 shrink-0">
                      <DateTime
                        v-if="getVersionTime(item.group.versions[0])"
                        :datetime="getVersionTime(item.group.versions[0])!"
                        class="text-xs text-fg-subtle hidden sm:block whitespace-nowrap w-24 text-end"
                        year="numeric"
                        month="short"
                        day="numeric"
                      />
                    </span>
                  </button>

                  <!-- ── Version rows ── -->
                  <CollapsiblePanel
                    :open="!item.group || isGroupOpen(item.group.groupKey)"
                    unmount-on-close
                    @opened="item.group && openingGroups.delete(item.group.groupKey)"
                  >
                    <div
                      v-for="version in item.versions"
                      :key="version"
                      class="border-t border-border"
                    >
                      <div
                        class="flex items-center gap-3 px-4 ps-11 py-2.5 group relative hover:bg-bg-subtle"
                      >
                        <!-- Version + badges -->
                        <div class="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                          <LinkBase
                            :to="packageRoute(packageName, version)"
                            :prefetch="false"
                            class="text-sm after:absolute after:inset-0 after:content-['']"
                            :class="
                              fullVersionMap?.get(version)?.deprecated
                                ? 'text-red-700 dark:text-red-400'
                                : ''
                            "
                            :classicon="
                              fullVersionMap?.get(version)?.deprecated
                                ? 'i-lucide:octagon-alert'
                                : undefined
                            "
                            :title="
                              fullVersionMap?.get(version)?.deprecated
                                ? version + ' · ' + $t('package.timeline.yanked')
                                : version
                            "
                            dir="ltr"
                          >
                            v{{ version }}
                          </LinkBase>
                          <ProvenanceBadge
                            v-if="fullVersionMap?.get(version)?.hasProvenance"
                            :package-name="packageName"
                            :version="version"
                            compact
                            :linked="false"
                            class="relative z-10"
                          />
                          <div
                            v-if="versionToTagsMap.get(version)?.length"
                            class="flex items-center gap-1 flex-wrap relative z-10"
                          >
                            <span
                              v-for="tag in versionToTagsMap.get(version)"
                              :key="tag"
                              class="text-4xs font-semibold uppercase tracking-wide"
                              :class="tag === 'latest' ? 'text-accent' : 'text-fg-subtle'"
                              :title="tag"
                            >
                              {{ tag }}
                            </span>
                          </div>
                          <span
                            v-if="fullVersionMap?.get(version)?.deprecated"
                            class="text-3xs font-medium text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/30 px-1.5 py-0.5 rounded relative z-10"
                            :title="fullVersionMap.get(version)!.deprecated"
                          >
                            {{ $t('package.timeline.yanked') }}
                          </span>
                        </div>

                        <!-- Downloads -->
                        <span
                          v-if="getVersionDownloads(version)"
                          class="w-28 grid grid-flow-col auto-cols-max items-center justify-end gap-1 text-xs text-fg-muted tabular-nums shrink-0 relative z-10"
                          :aria-label="getDownloadsAriaLabel(getVersionDownloads(version)!)"
                          :title="getDownloadsAriaLabel(getVersionDownloads(version)!)"
                          dir="ltr"
                        >
                          <span>{{ numberFormatter.format(getVersionDownloads(version)!) }}</span>
                          <span class="i-lucide:chart-line" aria-hidden="true"></span>
                        </span>
                        <span v-else class="w-28 shrink-0" />

                        <!-- Date -->
                        <div class="flex items-center gap-2 shrink-0 relative z-10">
                          <DateTime
                            v-if="getVersionTime(version)"
                            :datetime="getVersionTime(version)!"
                            class="text-xs text-fg-subtle hidden sm:block whitespace-nowrap w-24 text-end"
                            year="numeric"
                            month="short"
                            day="numeric"
                          />
                        </div>
                      </div>
                    </div>
                  </CollapsiblePanel>
                </div>
              </template>
            </WindowVirtualizer>

            <!-- SSR fallback: static list of first group headers -->
            <template #fallback>
              <div>
                <button
                  v-for="item in versionGroups.slice(0, SSR_COUNT)"
                  :key="item.groupKey"
                  type="button"
                  class="flex items-center gap-3 px-4 py-2.5 w-full text-start border-b border-border last:border-b-0"
                  :aria-expanded="false"
                >
                  <span class="w-4 h-4 flex items-center justify-center text-fg-subtle shrink-0">
                    <span class="i-lucide:chevron-right w-3 h-3 rtl-flip" aria-hidden="true" />
                  </span>
                  <span class="text-sm font-medium">{{ item.label }}</span>
                  <span class="text-xs text-fg-subtle">({{ item.versions.length }})</span>
                  <span v-if="item.versions[0]" class="text-xs text-fg-muted" dir="ltr"
                    >v{{ item.versions[0] }}</span
                  >
                  <span
                    v-if="groupDownloadsMap.has(item.groupKey)"
                    class="ms-auto w-28 grid grid-flow-col auto-cols-max items-center justify-end gap-1 text-xs text-fg-muted tabular-nums shrink-0"
                    :aria-label="getDownloadsAriaLabel(groupDownloadsMap.get(item.groupKey)!)"
                    dir="ltr"
                    :title="getDownloadsAriaLabel(groupDownloadsMap.get(item.groupKey)!)"
                  >
                    <span>{{ numberFormatter.format(groupDownloadsMap.get(item.groupKey)!) }}</span>
                    <span class="i-lucide:chart-line" aria-hidden="true"></span>
                  </span>
                  <span v-else class="ms-auto w-28 shrink-0" />
                  <span class="flex items-center gap-3 shrink-0">
                    <DateTime
                      v-if="getVersionTime(item.versions[0])"
                      :datetime="getVersionTime(item.versions[0])!"
                      class="text-xs text-fg-subtle hidden sm:block whitespace-nowrap w-24 text-end"
                      year="numeric"
                      month="short"
                      day="numeric"
                    />
                  </span>
                </button>
              </div>
            </template>
          </ClientOnly>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.icon-swap-enter-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.icon-swap-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
  animation: none !important;
}

.icon-swap-enter-from {
  opacity: 0;
  transform: scale(0.5);
}

.icon-swap-leave-to {
  opacity: 0;
  transform: scale(0.5);
}
</style>
