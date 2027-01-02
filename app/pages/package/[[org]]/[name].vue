<script setup lang="ts">
import { assertValidPackageName } from '#shared/utils/npm'
import { normalizePypiName } from '#shared/utils/pypi'
import {
  buildPackagePageInstallCommand,
  resolvePackagePageVersion,
} from '~/utils/pypi-package-page'

const readmeHeader = useTemplateRef('readmeHeader')
const isReadmeHeaderPinned = shallowRef(false)
const packageHeaderHeight = usePackageHeaderHeight()
const readmeStickyTop = computed(() => `${56 + (packageHeaderHeight.value || 44)}px`)

function isStickyPinned(el: HTMLElement | null): boolean {
  if (!el) return false

  const style = getComputedStyle(el)
  const top = parseFloat(style.top) || 0
  const rect = el.getBoundingClientRect()

  return Math.abs(rect.top - top) < 1
}

function checkHeaderPosition() {
  isReadmeHeaderPinned.value = isStickyPinned(readmeHeader.value)
}

useEventListener('scroll', checkHeaderPosition, { passive: true })
useEventListener('resize', checkHeaderPosition)

onMounted(() => {
  checkHeaderPosition()
})

const { packageName, requestedVersion: routeVersion } = usePackageRoute()
const route = useRoute()
const isVersionsRoute = computed(() => route.name === 'package-versions')
const requestedVersion = computed(() =>
  isVersionsRoute.value && typeof route.query.version === 'string'
    ? route.query.version
    : routeVersion.value,
)

defineOgImage(
  'Package.takumi',
  {
    name: () => packageName.value,
    version: () => requestedVersion.value,
    variant: 'download-chart',
  },
  [
    { key: 'og', alt: () => `PyPI package ${packageName.value} details` },
    {
      key: 'whatsapp',
      width: 800,
      height: 800,
      alt: () => `PyPI package ${packageName.value} details`,
    },
  ],
)

if (import.meta.server) {
  assertValidPackageName(packageName.value)
}

const packageRequest = usePackage(packageName, requestedVersion, () =>
  isVersionsRoute.value ? 'all' : 'recent',
)
const { data: pkg, status: packageStatus, error } = packageRequest
const projectName = computed(() => normalizePypiName(pkg.value?.name ?? packageName.value))

const resolvedVersion = computed(() => resolvePackagePageVersion(pkg.value, requestedVersion.value))

const readmeQuery = computed(() =>
  requestedVersion.value ? { version: requestedVersion.value } : {},
)
const { data: readmeResponse, status: readmeStatus } = useLazyFetch<ReadmeResponse>(
  () => {
    return `/api/pypi/readme/${packageName.value}`
  },
  {
    key: () => `readme:${packageName.value}:${requestedVersion.value || 'latest'}`,
    enabled: () => !isVersionsRoute.value,
    watch: [isVersionsRoute],
    query: readmeQuery,
    retry: 0,
    default: () => ({
      html: '',
      mdExists: false,
      playgroundLinks: [],
      toc: [],
      defaultValue: true,
    }),
  },
)

const {
  data: readmeMarkdownData,
  status: readmeMarkdownStatus,
  execute: fetchReadmeMarkdown,
} = useLazyFetch<ReadmeMarkdownResponse>(
  () => {
    return `/api/pypi/readme/markdown/${packageName.value}`
  },
  {
    key: () => `raw-readme:${packageName.value}:${requestedVersion.value || 'latest'}`,
    query: readmeQuery,
    retry: 0,
    server: false,
    immediate: false,
    watch: false,
    dedupe: 'defer',
    default: () => ({}),
  },
)

const {
  copied: copiedReadme,
  copy,
  copyPending: copyReadmePending,
} = useClipboard({
  copiedDuring: 2000,
})

function copyReadme() {
  copy(async () => {
    if (readmeMarkdownStatus.value !== 'success') await fetchReadmeMarkdown()
    return readmeMarkdownData.value?.markdown ?? ''
  })
}

function prefetchReadmeMarkdown() {
  if (readmeMarkdownStatus.value === 'idle') {
    fetchReadmeMarkdown()
  }
}

// Track active TOC item based on scroll position
const readmeData = computed(() => (readmeStatus.value === 'success' ? readmeResponse.value : null))
const tocItems = computed(() => readmeData.value?.toc ?? [])
const { activeId: activeTocId } = useActiveTocItem(tocItems, useTemplateRef('readme'))

function packageError() {
  if (error.value && error.value.statusCode !== 404) return error.value
  return createError({
    statusCode: 404,
    statusMessage: $t('package.not_found'),
    message: $t('package.not_found_message'),
  })
}

if (import.meta.client) {
  watch(
    [packageStatus, resolvedVersion],
    ([status, version]) => {
      if ((!version && status === 'success') || status === 'error') showError(packageError())
    },
    { immediate: true },
  )
}

const { versions: commandPaletteVersions, ensureLoaded: ensureCommandPaletteVersionsLoaded } =
  useCommandPalettePackageVersions(packageName)

const commandPalettePackageContext = computed(() => {
  const packageData = pkg.value
  if (!packageData) return null

  return {
    packageName: packageData.name,
    resolvedVersion: resolvedVersion.value ?? packageData['dist-tags']?.latest ?? null,
    latestVersion: packageData['dist-tags']?.latest ?? null,
    versions: commandPaletteVersions.value ?? Object.keys(packageData.versions ?? {}),
    documentationUrl: packageData.documentation,
    tarballUrl: packageData.requestedVersion?.dist.tarball ?? null,
  }
})

useCommandPalettePackageContext(commandPalettePackageContext, {
  onOpen: () => {
    if (!isVersionsRoute.value) return ensureCommandPaletteVersionsLoaded()
  },
})
useCommandPalettePackageCommands(commandPalettePackageContext)

// Detect two hydration scenarios where the external _payload.json is missing:
//
// 1. SPA fallback (200.html): No real content was server-rendered.
//    → Show skeleton while data fetches on the client.
//
// 2. SSR-rendered HTML missing payload: Content was rendered but the external _payload.json
//    returned an ISR fallback.
//    → Preserve the server-rendered DOM, don't flash to skeleton.
const nuxtApp = useNuxtApp()
const hasEmptyPayload =
  import.meta.client &&
  nuxtApp.payload.serverRendered &&
  !Object.keys(nuxtApp.payload.data ?? {}).length
const isSpaFallback = shallowRef(nuxtApp.isHydrating && hasEmptyPayload && !nuxtApp.payload.path)
const isHydratingWithServerContent = shallowRef(
  nuxtApp.isHydrating && hasEmptyPayload && nuxtApp.payload.path === route.path,
)
const hasServerContentOnly = shallowRef(hasEmptyPayload && nuxtApp.payload.path === route.path)

// When we have server-rendered content but no payload data, capture the server
// DOM before Vue's hydration replaces it. This lets us show the server-rendered
// HTML as a static snapshot while data refetches, avoiding any visual flash.
const serverRenderedHtml = shallowRef<string | null>(
  hasServerContentOnly.value
    ? (document.getElementById('package-article')?.innerHTML ?? null)
    : null,
)

if (isSpaFallback.value || isHydratingWithServerContent.value) {
  nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
    isSpaFallback.value = false
    isHydratingWithServerContent.value = false
  })
}

const displayVersion = computed(() => pkg.value?.requestedVersion ?? null)
// Process package description
const pkgDescription = useMarkdown(() => ({
  text: pkg.value?.description ?? '',
}))

// Keep latestVersion for comparison (to show "(latest)" badge)
const latestVersion = computed(() => {
  if (!pkg.value) return null
  const latestTag = pkg.value['dist-tags']?.latest
  if (!latestTag) return null
  return pkg.value.versions[latestTag] ?? null
})

const { data: project, status: projectStatus } = useLazyFetch(
  () => `/api/pypi/status/${packageName.value}`,
  { server: false, retry: 0 },
)

const { repositoryUrl } = useRepositoryUrl(displayVersion)

const repoRef = computed(() => (repositoryUrl.value ? parseRepoUrl(repositoryUrl.value) : null))

const viewOnGitProvider = useViewOnGitProvider(() => repoRef.value?.provider)

// Canonical URL for this package page
const site = useSiteConfig()
const canonicalUrl = computed(() => {
  const base = `${site.url}/package/${packageName.value}`
  return requestedVersion.value ? `${base}/v/${requestedVersion.value}` : base
})

// URL pattern for version selector - includes file path if present
const versionUrlPattern = computed(
  () => `/package/${pkg.value?.name || packageName.value}/v/{version}`,
)

useCommandPaletteVersionCommands(commandPalettePackageContext, versionUrlPattern)

const selectedPythonInstaller = useAfterHydration(
  useSelectedPackageManager(),
  DEFAULT_SETTINGS.pythonInstaller,
)
const pythonInstallCommand = computed(() => {
  const version =
    requestedVersion.value && requestedVersion.value !== 'latest' ? resolvedVersion.value : null
  return buildPackagePageInstallCommand({
    packageName: packageName.value,
    packageManager: selectedPythonInstaller.value,
    version,
  })
})
const { copied: copiedInstallCommand, copy: copyInstallCommand } = useClipboard({
  copiedDuring: 2000,
})

const pageTitle = computed(() => {
  if (!pkg.value) return 'Package - pypix'
  return requestedVersion.value
    ? `${pkg.value.name} ${resolvedVersion.value} - pypix`
    : `${pkg.value.name} - pypix`
})

useHead({
  link: [{ rel: 'canonical', href: canonicalUrl }],
})

useSeoMeta({
  title: pageTitle,
  ogTitle: pageTitle,
  twitterTitle: pageTitle,
  description: () => pkg.value?.description ?? '',
  ogDescription: () => pkg.value?.description ?? '',
  twitterDescription: () => pkg.value?.description ?? '',
})

const showSkeleton = shallowRef(false)

if (import.meta.server) {
  await packageRequest
  if (!resolvedVersion.value || error.value) throw packageError()
}
</script>

<template>
  <NuxtPage v-if="isVersionsRoute" :pkg="pkg" />
  <DevOnly v-else>
    <ButtonBase
      class="fixed bottom-4 inset-is-4 z-50 shadow-lg rounded-full! px-3! py-2!"
      classicon="i-simple-icons:skeleton"
      variant="primary"
      title="Toggle skeleton loader (development only)"
      :aria-pressed="showSkeleton"
      @click="showSkeleton = !showSkeleton"
    >
      <span class="text-xs">Skeleton</span>
    </ButtonBase>
  </DevOnly>
  <main v-if="!isVersionsRoute" class="flex-1 pb-8">
    <!-- Scenario 1: SPA fallback — show skeleton (no real content to preserve) -->
    <!-- Scenario 2: SSR missing payload — preserve server DOM, skip skeleton -->
    <PackageSkeleton
      v-if="
        isSpaFallback || (!hasServerContentOnly && (showSkeleton || packageStatus === 'pending'))
      "
    />

    <!-- During hydration without payload, show captured server HTML as a static snapshot.
         This avoids a visual flash: the user sees the server content while data refetches.
         v-html is safe here: the content originates from the server's own SSR output,
         captured from the DOM before hydration — it is not user-controlled input.
         We also show SSR output until critical data is loaded, so that after rendering dynamic
         content, the user receives the same result as he received from the server-->
    <article
      v-else-if="
        isHydratingWithServerContent ||
        (hasServerContentOnly && serverRenderedHtml && (!pkg || readmeResponse?.defaultValue))
      "
      id="package-article"
      class="container w-full"
      :class="$style.packagePage"
      v-html="serverRenderedHtml"
    />

    <template v-else-if="pkg">
      <PackageHeader
        :pkg="pkg"
        :resolved-version="resolvedVersion"
        :display-version="displayVersion"
        :latest-version="latestVersion"
        page="main"
        :version-url-pattern="versionUrlPattern"
      />
      <article id="package-article" :class="$style.packagePage" class="container w-full">
        <!-- Package details -->
        <section :class="$style.areaDetails">
          <div class="mb-4 pt-4">
            <!-- Description container with min-height to prevent CLS -->
            <div class="max-w-2xl">
              <p v-if="pkgDescription" class="text-fg-muted text-base m-0">
                <span v-html="pkgDescription" />
              </p>
              <p v-else class="text-fg-subtle text-base m-0 italic">
                {{ $t('package.no_description') }}
              </p>
            </div>

            <PackageExternalLinks :pkg />
          </div>
          <p v-if="displayVersion?.deprecated" role="alert" class="py-2 text-badge-orange">
            {{ $t('pypi_overview.yanked') }} · {{ displayVersion.deprecated }}
          </p>
          <dl
            class="grid grid-cols-2 sm:grid-cols-5 gap-4 py-4 border-y border-border text-sm font-mono [overflow-wrap:anywhere]"
          >
            <div>
              <dt class="text-xs font-sans text-fg-subtle uppercase tracking-wider">
                {{ $t('package.stats.published') }}
              </dt>
              <dd>
                <DateTime
                  v-if="resolvedVersion && pkg.time[resolvedVersion]"
                  :datetime="pkg.time[resolvedVersion]!"
                  date-style="medium"
                /><span v-else>—</span>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-sans text-fg-subtle uppercase tracking-wider">Python</dt>
              <dd dir="ltr">{{ displayVersion?.engines?.python || '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-sans text-fg-subtle uppercase tracking-wider">
                {{ $t('package.stats.license') }}
              </dt>
              <dd>
                <LicenseDisplay v-if="pkg.license" :license="pkg.license" /><span v-else>—</span>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-sans text-fg-subtle uppercase tracking-wider">
                {{ $t('pypi_overview.direct') }}
              </dt>
              <dd>
                <LinkBase to="#requirements">{{
                  pkg.releaseCounts?.direct ?? $t('pypi_overview.unknown')
                }}</LinkBase>
              </dd>
            </div>
            <div>
              <dt class="text-xs font-sans text-fg-subtle uppercase tracking-wider">
                {{ $t('pypi_overview.status') }}
              </dt>
              <dd>
                {{
                  project?.status?.status ??
                  (projectStatus === 'idle' || projectStatus === 'pending'
                    ? '…'
                    : $t('pypi_overview.unknown'))
                }}
              </dd>
            </div>
          </dl>
          <p v-if="project?.status?.reason" class="py-2 text-sm">{{ project.status.reason }}</p>
        </section>

        <section id="get-started" class="scroll-mt-20" :class="$style.areaInstall">
          <div class="flex flex-wrap items-center justify-between mb-3">
            <h2
              id="get-started-heading"
              class="group text-xs text-fg-subtle uppercase tracking-wider"
            >
              <LinkBase to="#get-started">
                {{ $t('package.get_started.title') }}
              </LinkBase>
            </h2>
            <LinkBase to="#distributions" classicon="i-lucide:download">{{
              $t('pypi_overview.files')
            }}</LinkBase>
          </div>
          <div>
            <div class="bg-bg-subtle border border-border rounded-lg overflow-hidden">
              <div class="flex gap-1.5 px-3 pt-2 sm:px-4 sm:pt-3">
                <span class="w-2.5 h-2.5 rounded-full bg-fg-subtle" />
                <span class="w-2.5 h-2.5 rounded-full bg-fg-subtle" />
                <span class="w-2.5 h-2.5 rounded-full bg-fg-subtle" />
              </div>
              <div class="px-3 pt-2 pb-3 sm:px-4 sm:pt-3 sm:pb-4 overflow-x-auto" dir="ltr">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="self-start text-fg-subtle font-mono text-sm select-none">$</span>
                  <code class="font-mono text-sm min-w-0">
                    <span class="text-fg-muted">{{ pythonInstallCommand }}</span>
                  </code>
                  <button
                    type="button"
                    class="px-2 py-0.5 font-mono text-xs text-fg-muted bg-bg-subtle/80 border border-border rounded transition-colors duration-200 hover:(text-fg border-border-hover) active:scale-95 focus-visible:outline-accent/70 select-none"
                    :aria-label="$t('package.get_started.copy_command')"
                    @click.stop="copyInstallCommand(pythonInstallCommand)"
                  >
                    <span aria-live="polite">{{
                      copiedInstallCommand ? $t('common.copied') : $t('common.copy')
                    }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div :class="$style.areaRelease">
          <div
            v-if="pkg.releaseCounts && resolvedVersion"
            :key="pkg.name + '@' + resolvedVersion"
            class="overflow-x-clip"
          >
            <PypiReleaseNotes :pkg :version="resolvedVersion" />
            <PypiReleaseDetails :pkg :version="resolvedVersion" />
            <PypiDistributions :name="pkg.name" :version="resolvedVersion" />
          </div>
          <PypiStats :key="projectName" :name="projectName">
            <LinkBase
              class="min-h-11 text-sm"
              :to="packageStatsRoute(pkg.name, resolvedVersion ?? 'latest')"
              classicon="i-lucide:chart-no-axes-column"
              >{{ $t('pypi_stats.open') }}</LinkBase
            >
          </PypiStats>
        </div>

        <PackageSidebar :class="$style.areaSidebar">
          <div class="flex flex-col gap-4 sm:gap-6 lg:pt-4">
            <section id="versions">
              <h2 class="text-xs uppercase text-fg-subtle tracking-wider py-2">
                {{ $t('package.versions.title') }}
              </h2>
              <ul class="text-sm divide-y divide-border-subtle">
                <li v-for="item in pkg.versions" :key="item.version">
                  <NuxtLink
                    :to="packageRoute(pkg.name, item.version)"
                    class="flex flex-wrap items-center gap-2 py-3 hover:underline"
                    active-class="text-accent"
                  >
                    <span class="font-mono">{{ item.version }}</span>
                    <span v-if="item.deprecated" class="text-xs text-badge-orange">{{
                      $t('pypi_distributions.yanked')
                    }}</span>
                    <span
                      v-else-if="item.version === latestVersion?.version"
                      class="text-xs text-accent"
                      >{{ $t('package.timeline.latest') }}</span
                    >
                    <DateTime
                      v-if="pkg.time[item.version]"
                      :datetime="pkg.time[item.version]!"
                      class="ms-auto text-xs text-fg-muted"
                      date-style="medium"
                    />
                  </NuxtLink>
                </li>
              </ul>
              <LinkBase
                class="py-2 text-sm"
                :to="packageVersionsRoute(pkg.name, resolvedVersion)"
                data-testid="view-all-versions-link"
                >{{ $t('package.versions.view_all_versions') }}</LinkBase
              >
            </section>
          </div>
        </PackageSidebar>

        <!-- README -->
        <section id="readme" class="min-w-0 scroll-mt-20" :class="$style.areaReadme">
          <div
            ref="readmeHeader"
            class="flex [@media(min-height:800px)]:sticky z-10 flex-wrap items-center justify-between mb-3 py-2 -mx-1 px-2 transition-shadow duration-200"
            :class="{ 'bg-bg border-border border-b': isReadmeHeaderPinned }"
            :style="{ top: readmeStickyTop }"
          >
            <h2 id="readme-heading" class="group text-fg-subtle uppercase font-medium">
              <LinkBase to="#readme">
                {{ $t('package.readme.title') }}
              </LinkBase>
            </h2>
            <div class="flex gap-2">
              <TooltipApp
                v-if="readmeData?.mdExists"
                :text="$t('pypi_overview.copy')"
                position="bottom"
              >
                <ButtonBase
                  @mouseenter="prefetchReadmeMarkdown"
                  @focus="prefetchReadmeMarkdown"
                  @click="copyReadme"
                  :aria-pressed="copiedReadme"
                  :aria-label="copiedReadme ? $t('common.copied') : $t('pypi_overview.copy')"
                  :classicon="copiedReadme ? 'i-lucide:check' : 'i-lucide:copy'"
                >
                  <span>{{ copiedReadme ? $t('common.copied') : $t('common.copy') }}</span>
                  <span
                    v-if="copyReadmePending"
                    class="i-lucide:loader-circle animate-spin size-4"
                  ></span>
                </ButtonBase>
              </TooltipApp>
              <ReadmeTocDropdown
                v-if="readmeData?.toc && readmeData.toc.length > 1"
                :toc="readmeData.toc"
                :active-id="activeTocId"
              />
            </div>
          </div>

          <!-- eslint-disable vue/no-v-html -- HTML is sanitized server-side -->
          <Readme v-if="readmeData?.html" ref="readme" :html="readmeData.html" />
          <p
            v-else-if="readmeStatus === 'pending'"
            class="flex items-center gap-2 text-fg-subtle italic"
          >
            <span class="i-svg-spinners:ring-resize w-4 h-4" aria-hidden="true" />
            <span>{{ $t('common.loading') }}…</span>
          </p>
          <p v-else-if="readmeStatus === 'error'" class="text-fg-muted italic">
            {{ $t('package.readme.error_loading') }}
          </p>
          <p
            v-else-if="readmeStatus === 'success' && !readmeData?.html"
            class="text-fg-muted italic"
          >
            {{ $t('package.readme.no_readme') }}
            <a
              v-if="repositoryUrl"
              :href="repositoryUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="link text-fg underline underline-offset-4 decoration-fg-subtle hover:(decoration-fg text-fg) transition-colors duration-200"
            >
              {{ viewOnGitProvider }}</a
            >
          </p>
        </section>
      </article>
    </template>

    <!-- Error state -->
    <div
      v-else-if="packageStatus === 'error'"
      role="alert"
      class="flex flex-col items-center py-20 text-center container w-full"
    >
      <h1 class="font-mono text-2xl font-medium mb-4">
        {{ $t('package.not_found') }}
      </h1>
      <p class="text-fg-muted mb-8">
        {{ error?.message ?? $t('package.not_found_message') }}
      </p>
      <LinkBase variant="button-secondary" :to="{ name: 'index' }">{{
        $t('common.go_back_home')
      }}</LinkBase>
    </div>
  </main>
</template>

<style module>
.packagePage {
  display: grid;
  gap: 2rem;
  word-wrap: break-word;
  overflow-wrap: break-word;

  /* Mobile: single column, sidebar above readme */
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'details'
    'install'
    'release'
    'sidebar'
    'readme';
}

/* Tablet/medium: install/release full width, readme+sidebar side by side */
@media (min-width: 1024px) {
  .packagePage {
    grid-template-columns: 2fr 1fr;
    grid-template-areas:
      'details details'
      'install sidebar'
      'release   sidebar'
      'readme  sidebar';
    grid-template-rows: auto auto auto 1fr;
  }
}

/* Desktop: floating sidebar alongside all content */
@media (min-width: 1280px) {
  .packagePage {
    grid-template-columns: 1fr 20rem;
    grid-template-areas:
      'details sidebar'
      'install sidebar'
      'release   sidebar'
      'readme  sidebar';
    grid-template-rows: auto auto auto 1fr;
  }
}

/* Ensure all children respect max-width */
.packagePage > * {
  max-width: 100%;
  min-width: 0;
}

.areaDetails {
  grid-area: details;
}

.areaInstall {
  grid-area: install;
}

/* Allow install command text to break on narrow screens */
.areaInstall code {
  word-break: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.areaRelease {
  grid-area: release;
}

.areaReadme {
  grid-area: readme;
}

.areaReadme > :global(.readme) {
  overflow-x: hidden;
}

.areaSidebar {
  grid-area: sidebar;
}

@media (max-width: 639.9px) {
  .packagePage {
    padding-bottom: calc(4.5rem + env(safe-area-inset-bottom, 0px));
  }
}
</style>
