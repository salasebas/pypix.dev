<script lang="ts">
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
</script>

<script setup lang="ts">
import type { PackageFileTree, PackageFileTreeResponse } from '#shared/types'
import { joinURL } from 'ufo'

const REPO_PROVIDER_ICONS: Record<string, string> = {
  github: 'i-simple-icons:github',
  gitlab: 'i-simple-icons:gitlab',
  bitbucket: 'i-simple-icons:bitbucket',
  codeberg: 'i-simple-icons:codeberg',
  gitea: 'i-simple-icons:gitea',
  forgejo: 'i-simple-icons:forgejo',
  gitee: 'i-simple-icons:gitee',
  sourcehut: 'i-simple-icons:sourcehut',
  tangled: 'i-custom:tangled',
  radicle: 'i-lucide:network',
}

const { name, version, variant } = defineProps<{
  name: string
  version: string | null
  variant: 'download-chart' | 'code-tree' | 'function-tree'
}>()

const { data: pkg, error } = await usePackage(name, version)
if (error.value) throw error.value
if (!pkg.value?.requestedVersion) throw createError({ statusCode: 404 })

const displayVersion = computed(() => pkg.value?.requestedVersion ?? null)

const repositoryUrl = computed(() => {
  const repo = displayVersion.value?.repository
  if (!repo?.url) return null
  let url = normalizeGitUrl(repo.url)
  // append `repository.directory` for monorepo packages
  if (repo.directory) {
    url = joinURL(`${url}/tree/HEAD`, repo.directory)
  }
  return url
})

const { repoRef, stars, refresh: refreshRepoMeta } = useRepoMeta(repositoryUrl)
const repoProviderIcon = computed(() => {
  const provider = repoRef.value?.provider
  return provider ? (REPO_PROVIDER_ICONS[provider] ?? 'i-lucide:code') : 'i-lucide:code'
})

const formattedStars = computed(() => (stars.value > 0 ? compactFormat.format(stars.value) : ''))

const totalLikes = shallowRef(0)
const formattedLikes = computed(() =>
  totalLikes.value ? compactFormat.format(totalLikes.value) : '',
)

const pkgNameParts = computed(() => {
  const n = pkg.value?.name
  if (!n?.startsWith('@')) return { org: null, short: n }
  const slashIdx = n.indexOf('/')
  return { org: n.slice(0, slashIdx), short: n.slice(slashIdx + 1) }
})

// Flatten file tree into renderable rows for code-tree variant
interface TreeRow {
  name: string
  depth: number
  isDir: boolean
}
const treeRows = shallowRef<TreeRow[]>([])

async function fetchCodeTree() {
  const ver = displayVersion.value?.version
  if (!ver) return

  const resp = await $fetch<PackageFileTreeResponse>(
    `/api/pypi/files/${encodeURIComponent(name)}/v/${encodeURIComponent(ver)}`,
    { timeout: 3000, retry: 0 },
  ).catch(() => null)
  if (!resp?.tree) return

  const rows: TreeRow[] = []
  const MAX_ROWS = 25

  function walk(nodes: PackageFileTree[], depth: number) {
    for (const node of nodes) {
      if (rows.length >= MAX_ROWS) return
      rows.push({ name: node.name, depth, isDir: node.type === 'directory' })
      if (node.children) walk(node.children, depth + 1)
    }
  }
  walk(resp.tree, 0)
  treeRows.value = rows
}

const fetchLikes = import.meta.test
  ? // need deterministic likes for testing
    Promise.resolve().then(() => {
      totalLikes.value = 83
    })
  : $fetch<{ totalLikes: number }>(`/api/social/likes/${name}`).then(d => {
      totalLikes.value = d?.totalLikes ?? 0
    })

try {
  await Promise.all([
    refreshRepoMeta({ dedupe: 'defer' }),
    variant === 'code-tree' ? fetchCodeTree() : undefined,
    fetchLikes,
  ])
} catch (err) {
  console.warn('[og-image-package] Failed to load data server-side:', err)
  throw err
}
</script>

<template>
  <OgLayout data-theme="dark">
    <div class="px-15 py-12 flex flex-col justify-center gap-12 h-full">
      <OgBrand :height="48" />

      <div class="flex flex-col max-w-full gap-3">
        <div
          v-if="pkgNameParts.org"
          class="lg:text-5xl text-3xl font-mono tracking-tight leading-none"
          style="opacity: 0.5; text-overflow: ellipsis; line-clamp: 1"
        >
          {{ pkgNameParts.org }}
        </div>
        <div
          class="tracking-tighter font-mono leading-none overflow-hidden"
          :class="
            (pkgNameParts.short?.length ?? 0) > 20 ? 'lg:text-6xl text-4xl' : 'lg:text-7xl text-5xl'
          "
          style="text-overflow: ellipsis; line-clamp: 1; word-break: break-all"
        >
          {{ pkgNameParts.short }}
        </div>
        <div
          v-if="displayVersion"
          class="pt-3 lg:text-4xl text-3xl font-mono tracking-tight leading-none"
          style="opacity: 0.7; text-overflow: ellipsis; line-clamp: 1"
        >
          v{{ displayVersion.version }}
        </div>
      </div>

      <div class="flex flex-col gap-3 text-4xl text-fg-muted">
        <div v-if="repositoryUrl" class="flex items-center gap-2">
          <div
            :class="[repoProviderIcon, 'shrink-0 text-fg-muted']"
            style="width: 24px; height: 24px"
          />
          <span v-if="repoRef" class="max-w-[500px]" style="text-overflow: ellipsis">
            {{ repoRef.owner }}<span class="opacity-50">/</span>{{ repoRef.repo }}
          </span>
          <span v-else>{{ $t('package.links.repo') }}</span>
        </div>

        <div class="flex items-center gap-5">
          <span v-if="formattedStars" class="flex items-center gap-2" data-testid="stars">
            <div
              class="i-lucide:star shrink-0 text-fg-muted"
              style="width: 24px; height: 24px; fill: white"
            />
            <span>{{ formattedStars }}</span>
          </span>

          <span v-if="formattedLikes" class="flex items-center gap-2" data-testid="likes">
            <div
              class="i-lucide:heart shrink-0 text-fg-muted"
              style="width: 24px; height: 24px; fill: white"
            />
            <span>{{ formattedLikes }}</span>
          </span>

          <div
            v-if="pkg?.license && !pkg.license.includes(' ')"
            class="flex items-center gap-2"
            data-testid="license"
          >
            <div
              class="i-lucide:scale shrink-0 text-fg-subtle self-center"
              style="width: 24px; height: 24px"
            />
            <span>{{ pkg.license }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Code tree variant -->
    <div
      v-if="variant === 'code-tree' && treeRows.length"
      class="text-fg-muted absolute force-right-8 top-8 bottom-8 w-[340px] flex flex-col gap-0 opacity-30 overflow-hidden font-mono text-4.5 leading-8"
    >
      <div
        v-for="(row, i) in treeRows"
        :key="i"
        class="flex items-center gap-3 whitespace-nowrap text-fg"
        :style="{ paddingLeft: `${row.depth * 20}px` }"
      >
        <div
          v-if="row.isDir"
          class="text-fg-muted shrink-0 i-lucide:folder"
          style="width: 20px; height: 20px"
        />
        <div
          v-else
          class="text-fg-muted shrink-0 i-lucide:file"
          style="width: 20px; height: 20px"
        />
        <span class="text-fg-muted">{{ row.name }}</span>
      </div>
    </div>
  </OgLayout>
</template>
