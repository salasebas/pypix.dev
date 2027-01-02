<script setup lang="ts">
import { compare } from 'semver'
import {
  buildVersionToTagsMap,
  getPrereleaseChannel,
  getVersionGroupKey,
  getVersionGroupLabel,
  isSameVersionGroup,
} from '~/utils/versions'
import { fetchAllPackageVersions } from '~/utils/npm/api'

const props = withDefaults(
  defineProps<{
    packageName: string
    currentVersion: string
    versions: Record<string, unknown>
    distTags: Record<string, string>
    /** URL pattern for navigation. Use {version} as placeholder. */
    urlPattern: string
    /** Which edge of the button the list lines up with. */
    align?: 'start' | 'end'
  }>(),
  { align: 'start' },
)

const isOpen = shallowRef(false)
const scrollArea = useTemplateRef('scrollArea')
const listboxRef = computed(() => scrollArea.value?.viewport)
const focusedIndex = shallowRef(-1)

// ============================================================================
// Version Display Types
// ============================================================================

interface VersionDisplay {
  version: string
  tags?: string[]
  isCurrent?: boolean
}

interface VersionGroup {
  id: string
  label: string
  primaryVersion: VersionDisplay
  versions: VersionDisplay[]
  isExpanded: boolean
  isLoading: boolean
}

// ============================================================================
// State
// ============================================================================

/** All version groups (dist-tags + major versions) */
const versionGroups = ref<VersionGroup[]>([])

/** Whether we've loaded all versions from the API */
const hasLoadedAll = shallowRef(false)

/** Loading state for initial all-versions fetch */
const isLoadingAll = shallowRef(false)

/** Cached full version list */
const allVersionsCache = shallowRef<PackageVersionInfo[] | null>(null)

/** Whether non-tagged version groups are visible */
const showAllGroups = shallowRef(false)

// ============================================================================
// Computed
// ============================================================================

const latestVersion = computed(() => props.distTags.latest)

const versionToTags = computed(() => buildVersionToTagsMap(props.distTags))

function isGroupVisible(group: VersionGroup) {
  return !hasLoadedAll.value || showAllGroups.value || !!group.primaryVersion.tags?.length
}

const visibleVersionGroups = computed(() => versionGroups.value.filter(isGroupVisible))

const hasAdditionalGroups = computed(() =>
  versionGroups.value.some(group => !group.primaryVersion.tags?.length),
)

/** Get URL for a specific version */
function getVersionUrl(version: string): string {
  return props.urlPattern.replace('{version}', version)
}

/** Safe semver comparison with fallback */
function safeCompareVersions(a: string, b: string): number {
  try {
    return compare(a, b)
  } catch {
    return a.localeCompare(b)
  }
}

// ============================================================================
// Initial Groups (SSR-safe, from props only)
// ============================================================================

/** Build initial version groups from dist-tags only */
function buildInitialGroups(): VersionGroup[] {
  const groups: VersionGroup[] = []
  const seenVersions = new Set<string>()

  // Group tags by version (multiple tags can point to same version)
  const versionMap = new Map<string, { tags: string[] }>()
  for (const [tag, version] of Object.entries(props.distTags)) {
    const existing = versionMap.get(version)
    if (existing) {
      existing.tags.push(tag)
    } else {
      versionMap.set(version, { tags: [tag] })
    }
  }

  // Sort tags within each version: 'latest' first, then alphabetically
  for (const entry of versionMap.values()) {
    entry.tags.sort((a, b) => {
      if (a === 'latest') return -1
      if (b === 'latest') return 1
      return a.localeCompare(b)
    })
  }

  // Build groups from tagged versions, sorted by version descending
  const sortedEntries = Array.from(versionMap.entries()).sort((a, b) =>
    safeCompareVersions(b[0], a[0]),
  )

  for (const [version, { tags }] of sortedEntries) {
    seenVersions.add(version)
    const primaryTag = tags[0]!

    groups.push({
      id: `tag:${primaryTag}`,
      label: primaryTag,
      primaryVersion: {
        version,
        tags,
        isCurrent: version === props.currentVersion,
      },
      versions: [], // Will be populated when expanded
      isExpanded: false,
      isLoading: false,
    })
  }

  return groups
}

// Initialize groups
versionGroups.value = buildInitialGroups()

// ============================================================================
// Load All Versions
// ============================================================================

async function loadAllVersions(): Promise<PackageVersionInfo[]> {
  if (allVersionsCache.value) return allVersionsCache.value

  isLoadingAll.value = true
  try {
    const versions = await fetchAllPackageVersions(props.packageName)
    allVersionsCache.value = versions
    hasLoadedAll.value = true
    return versions
  } finally {
    isLoadingAll.value = false
  }
}

/** Process loaded versions and populate groups */
function processLoadedVersions(allVersions: PackageVersionInfo[]) {
  const groups: VersionGroup[] = []
  const claimedVersions = new Set<string>()

  // Process each dist-tag and find its channel versions
  for (const [tag, tagVersion] of Object.entries(props.distTags)) {
    // Skip if we already have a group for this version
    const existingGroup = groups.find(g => g.primaryVersion.version === tagVersion)
    if (existingGroup) {
      // Add tag to existing group
      if (!existingGroup.primaryVersion.tags?.includes(tag)) {
        existingGroup.primaryVersion.tags = [...(existingGroup.primaryVersion.tags ?? []), tag]
        existingGroup.primaryVersion.tags.sort((a, b) => {
          if (a === 'latest') return -1
          if (b === 'latest') return 1
          return a.localeCompare(b)
        })
        // Update label to primary tag
        existingGroup.label = existingGroup.primaryVersion.tags[0]!
        existingGroup.id = `tag:${existingGroup.label}`
      }
      continue
    }

    const tagChannel = getPrereleaseChannel(tagVersion)

    // Find all versions in the same version group + prerelease channel
    // For 0.x versions, this means same major.minor; for 1.x+, same major
    const channelVersions = allVersions
      .filter(v => {
        const vChannel = getPrereleaseChannel(v.version)
        return isSameVersionGroup(v.version, tagVersion) && vChannel === tagChannel
      })
      .sort((a, b) => safeCompareVersions(b.version, a.version))
      .map(v => ({
        version: v.version,
        tags: versionToTags.value.get(v.version),
        isCurrent: v.version === props.currentVersion,
      }))

    // Mark these versions as claimed
    for (const v of channelVersions) {
      claimedVersions.add(v.version)
    }

    groups.push({
      id: `tag:${tag}`,
      label: tag,
      primaryVersion: {
        version: tagVersion,
        tags: versionToTags.value.get(tagVersion),
        isCurrent: tagVersion === props.currentVersion,
      },
      versions: channelVersions,
      isExpanded: false,
      isLoading: false,
    })
  }

  // Sort groups by primary version descending
  groups.sort((a, b) => safeCompareVersions(b.primaryVersion.version, a.primaryVersion.version))

  // Deduplicate groups with same version (merge their tags)
  const deduped: VersionGroup[] = []
  for (const group of groups) {
    const existing = deduped.find(g => g.primaryVersion.version === group.primaryVersion.version)
    if (existing) {
      // Merge tags
      const allTags = [
        ...(existing.primaryVersion.tags ?? []),
        ...(group.primaryVersion.tags ?? []),
      ]
      const uniqueTags = [...new Set(allTags)].sort((a, b) => {
        if (a === 'latest') return -1
        if (b === 'latest') return 1
        return a.localeCompare(b)
      })
      existing.primaryVersion.tags = uniqueTags
      existing.label = uniqueTags[0]!
      existing.id = `tag:${existing.label}`
    } else {
      deduped.push(group)
    }
  }

  // Group unclaimed versions by version group key
  // For 0.x versions, group by major.minor (e.g., "0.9", "0.10")
  // For 1.x+, group by major (e.g., "1", "2")
  const byGroupKey = new Map<string, VersionDisplay[]>()
  for (const v of allVersions) {
    if (claimedVersions.has(v.version)) continue

    const groupKey = getVersionGroupKey(v.version)
    if (!byGroupKey.has(groupKey)) {
      byGroupKey.set(groupKey, [])
    }
    byGroupKey.get(groupKey)!.push({
      version: v.version,
      tags: versionToTags.value.get(v.version),
      isCurrent: v.version === props.currentVersion,
    })
  }

  // Sort within each group and create groups
  // Sort group keys: "2", "1", "0.10", "0.9" (descending)
  const sortedGroupKeys = Array.from(byGroupKey.keys()).sort((a, b) => {
    // Parse as numbers for proper sorting
    const [aMajor, aMinor] = a.split('.').map(Number)
    const [bMajor, bMinor] = b.split('.').map(Number)
    if (aMajor !== bMajor) return (bMajor ?? 0) - (aMajor ?? 0)
    return (bMinor ?? -1) - (aMinor ?? -1)
  })

  for (const groupKey of sortedGroupKeys) {
    const versions = byGroupKey.get(groupKey)!
    versions.sort((a, b) => safeCompareVersions(b.version, a.version))

    const primaryVersion = versions[0]
    if (primaryVersion) {
      deduped.push({
        id: `group:${groupKey}`,
        label: getVersionGroupLabel(groupKey),
        primaryVersion,
        versions,
        isExpanded: false,
        isLoading: false,
      })
    }
  }

  versionGroups.value = deduped
}

// ============================================================================
// Expand/Collapse
// ============================================================================

async function toggleGroup(groupId: string) {
  const group = versionGroups.value.find(g => g.id === groupId)
  if (!group) return

  if (group.isLoading) return

  if (hasLoadedAll.value) {
    if (hasNestedVersions(group)) {
      group.isExpanded = !group.isExpanded
      return
    }

    if (controlsAdditionalGroups(group)) {
      showAllGroups.value = !showAllGroups.value
    }

    return
  }

  group.isLoading = true
  try {
    const allVersions = await loadAllVersions()
    processLoadedVersions(allVersions)
    await nextTick()

    // Find the group again after processing (it may have moved)
    const updatedGroup = versionGroups.value.find(g => g.id === groupId)
    if (updatedGroup) {
      if (hasNestedVersions(updatedGroup)) {
        updatedGroup.isExpanded = true
      } else if (controlsAdditionalGroups(updatedGroup)) {
        showAllGroups.value = true
      }
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to load versions:', error)
  } finally {
    group.isLoading = false
  }
}

// ============================================================================
// Keyboard Navigation
// ============================================================================

/** Flat list of navigable items for keyboard navigation */
const flatItems = computed(() => {
  const items: Array<{ type: 'group' | 'version'; groupId: string; version?: VersionDisplay }> = []

  for (const group of visibleVersionGroups.value) {
    items.push({ type: 'group', groupId: group.id, version: group.primaryVersion })

    if (group.isExpanded && group.versions.length > 1) {
      // Skip first version (it's the primary)
      for (const v of group.versions.slice(1)) {
        items.push({ type: 'version', groupId: group.id, version: v })
      }
    }
  }

  return items
})

function openFromArrow(event: KeyboardEvent) {
  if (isOpen.value) return
  event.preventDefault()
  isOpen.value = true
}

function handleListboxKeydown(event: KeyboardEvent) {
  const items = flatItems.value

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      focusedIndex.value = Math.min(focusedIndex.value + 1, items.length - 1)
      scrollToFocused()
      break
    case 'ArrowUp':
      event.preventDefault()
      focusedIndex.value = Math.max(focusedIndex.value - 1, 0)
      scrollToFocused()
      break
    case 'Home':
      event.preventDefault()
      focusedIndex.value = 0
      scrollToFocused()
      break
    case 'End':
      event.preventDefault()
      focusedIndex.value = items.length - 1
      scrollToFocused()
      break
    case 'ArrowRight': {
      event.preventDefault()
      const item = items[focusedIndex.value]
      if (item?.type === 'group') {
        const group = versionGroups.value.find(g => g.id === item.groupId)
        if (group && !isGroupOpen(group) && canToggleGroup(group)) {
          toggleGroup(item.groupId)
        }
      }
      break
    }
    case 'ArrowLeft': {
      event.preventDefault()
      const item = items[focusedIndex.value]
      if (item?.type === 'group') {
        const group = versionGroups.value.find(g => g.id === item.groupId)
        if (group?.isExpanded) {
          group.isExpanded = false
        } else if (group && controlsAdditionalGroups(group) && showAllGroups.value) {
          showAllGroups.value = false
        }
      } else if (item?.type === 'version') {
        // Jump to parent group
        const groupIndex = items.findIndex(i => i.type === 'group' && i.groupId === item.groupId)
        if (groupIndex >= 0) {
          focusedIndex.value = groupIndex
          scrollToFocused()
        }
      }
      break
    }
    case 'Enter':
    case ' ':
      if (event.target !== event.currentTarget) return
      event.preventDefault()
      if (focusedIndex.value >= 0 && focusedIndex.value < items.length) {
        const item = items[focusedIndex.value]
        if (item?.version) {
          navigateToVersion(item.version.version)
        }
      }
      break
  }
}

function isListboxFocused() {
  return document.activeElement === listboxRef.value
}

function scrollToFocused() {
  nextTick(() => {
    const focused = listboxRef.value?.querySelector('[data-focused="true"]')
    focused?.scrollIntoView({ block: 'nearest' })
  })
}

function navigateToVersion(version: string) {
  isOpen.value = false
  navigateTo(getVersionUrl(version))
}

function hasNestedVersions(group: VersionGroup): boolean {
  return group.versions.length > 1
}

function controlsAdditionalGroups(group: VersionGroup): boolean {
  return (
    Boolean(group.primaryVersion.tags?.length) &&
    !hasNestedVersions(group) &&
    hasAdditionalGroups.value
  )
}

function isGroupOpen(group: VersionGroup): boolean {
  return group.isExpanded || (controlsAdditionalGroups(group) && showAllGroups.value)
}

function canToggleGroup(group: VersionGroup): boolean {
  return (
    group.isLoading ||
    hasNestedVersions(group) ||
    !hasLoadedAll.value ||
    controlsAdditionalGroups(group)
  )
}

// Reset focused index when dropdown opens
watch(isOpen, open => {
  if (open) {
    // Find current version in flat list
    const currentIdx = flatItems.value.findIndex(item => item.version?.isCurrent)
    focusedIndex.value = currentIdx >= 0 ? currentIdx : 0
  }
})

// Rebuild groups when props change
watch(
  () => [props.distTags, props.versions, props.currentVersion],
  () => {
    showAllGroups.value = false
    if (hasLoadedAll.value && allVersionsCache.value) {
      processLoadedVersions(allVersionsCache.value)
    } else {
      versionGroups.value = buildInitialGroups()
    }
  },
)
</script>

<template>
  <PopoverBase
    v-model:open="isOpen"
    :align
    :label="$t('package.versions.title')"
    initial-focus="[role='listbox']"
    class="min-w-64"
  >
    <template #trigger="{ props: trigger }">
      <button
        v-bind="trigger"
        type="button"
        class="break-all text-start text-fg-subtle font-mono text-sm cursor-pointer hover:text-fg transition-[color] rounded"
        data-testid="version-selector-button"
        @keydown.down="openFromArrow"
      >
        <span dir="ltr" class="me-1.5">{{ currentVersion }}</span>
        <span
          v-if="currentVersion === latestVersion"
          class="text-xs px-1.5 py-0.5 rounded badge-accent font-sans font-medium me-1.5"
        >
          latest
        </span>
        <span class="popup-chevron i-lucide:chevron-down vertical-middle" aria-hidden="true" />
      </button>
    </template>
    <ScrollArea
      ref="scrollArea"
      role="listbox"
      tabindex="0"
      :aria-label="$t('package.versions.title')"
      :aria-activedescendant="
        focusedIndex >= 0 ? `version-${flatItems[focusedIndex]?.version?.version}` : undefined
      "
      class="popup-scroll focus-visible:outline-none!"
      @keydown="handleListboxKeydown"
    >
      <!-- Version groups -->
      <CollapsiblePanel
        v-for="group in versionGroups"
        :key="group.id"
        :open="isGroupVisible(group)"
        unmount-on-close
      >
        <!-- Group header (primary version) -->
        <div
          :id="`version-${group.primaryVersion.version}`"
          role="option"
          :aria-selected="group.primaryVersion.isCurrent"
          :data-focused="
            flatItems[focusedIndex]?.groupId === group.id &&
            flatItems[focusedIndex]?.type === 'group'
          "
          class="popup-item font-mono ps-1.5 hover:(bg-bg-elevated text-fg)"
        >
          <!-- Expand button -->
          <button
            v-if="canToggleGroup(group)"
            type="button"
            class="size-6 rounded flex items-center justify-center text-fg-subtle cursor-pointer hover:text-fg transition-colors shrink-0"
            :aria-expanded="isGroupOpen(group)"
            :aria-label="isGroupOpen(group) ? $t('common.collapse') : $t('common.expand')"
            @click.stop="toggleGroup(group.id)"
          >
            <span
              v-if="group.isLoading"
              class="i-svg-spinners:ring-resize w-3 h-3"
              aria-hidden="true"
            />
            <span
              v-else
              class="i-lucide:chevron-right w-3 h-3 motion-safe:transition-transform motion-safe:duration-250 rtl-flip"
              :class="{ 'rotate-90': isGroupOpen(group) }"
              aria-hidden="true"
            />
          </button>
          <span v-else class="size-6 shrink-0" />

          <!-- Version link -->
          <NuxtLink
            :to="getVersionUrl(group.primaryVersion.version)"
            class="flex-1 truncate py-1"
            @click="isOpen = false"
          >
            <span dir="ltr">
              {{ group.primaryVersion.version }}
            </span>
          </NuxtLink>

          <!-- Tags -->
          <span v-if="group.primaryVersion.tags?.length" class="flex items-center gap-1 shrink-0">
            <span
              v-for="tag in group.primaryVersion.tags"
              :key="tag"
              class="text-xs px-1.5 py-0.5 rounded font-sans font-medium"
              :class="tag === 'latest' ? 'badge-accent' : 'badge-subtle'"
            >
              {{ tag }}
            </span>
          </span>
        </div>

        <!-- Expanded versions -->
        <CollapsiblePanel
          :open="group.isExpanded && group.versions.length > 1"
          @opened="isListboxFocused() && scrollToFocused()"
          unmount-on-close
        >
          <div class="ms-3.5 ps-1.5 border-is border-border">
            <template v-for="v in group.versions.slice(1)" :key="v.version">
              <NuxtLink
                :id="`version-${v.version}`"
                :to="getVersionUrl(v.version)"
                role="option"
                :aria-selected="v.isCurrent"
                :data-focused="
                  flatItems[focusedIndex]?.groupId === group.id &&
                  flatItems[focusedIndex]?.type === 'version' &&
                  flatItems[focusedIndex]?.version?.version === v.version
                "
                class="popup-item font-mono text-xs justify-between hover:(bg-bg-elevated text-fg)"
                @click="isOpen = false"
              >
                <span class="truncate" dir="ltr">{{ v.version }}</span>
                <span v-if="v.tags?.length" class="flex items-center gap-1 shrink-0">
                  <span
                    v-for="tag in v.tags"
                    :key="tag"
                    class="text-4xs px-1 py-0.5 rounded font-sans font-medium"
                    :class="tag === 'latest' ? 'badge-accent' : 'badge-subtle'"
                  >
                    {{ tag }}
                  </span>
                </span>
              </NuxtLink>
            </template>
          </div>
        </CollapsiblePanel>
      </CollapsiblePanel>
    </ScrollArea>
    <div class="popup-separator" />
    <NuxtLink
      :to="packageVersionsRoute(packageName, currentVersion)"
      class="popup-item text-xs hover:(bg-bg-elevated text-fg)"
      @click="isOpen = false"
    >
      {{
        $t(
          'package.versions.view_all',
          { count: Object.keys(versions).length },
          Object.keys(versions).length,
        )
      }}
    </NuxtLink>
  </PopoverBase>
</template>
