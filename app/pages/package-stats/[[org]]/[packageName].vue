<script setup lang="ts">
import { normalizePypiName } from '#shared/utils/pypi'

definePageMeta({
  name: 'stats',
  path: '/package-stats/:org?/:packageName/v/:version',
  preserveScrollOnQuery: true,
})

const route = useRoute('stats')
const { t } = useI18n()

const packageName = computed(() =>
  route.params.org ? `${route.params.org}/${route.params.packageName}` : route.params.packageName,
)
const requestedVersion = computed(() => route.params.version)
const packageRequest = usePackage(packageName, requestedVersion)
if (import.meta.server) await packageRequest
const { data: pkg, error, refresh } = packageRequest
const release = computed(() => pkg.value?.requestedVersion)
const version = computed(() => release.value?.version ?? requestedVersion.value)
const projectName = computed(() => normalizePypiName(pkg.value?.name ?? packageName.value))
const latestVersion = computed(() => {
  const latest = pkg.value?.['dist-tags']?.latest
  return (latest && pkg.value?.versions[latest]) || null
})
const versionUrlPattern = computed(() => {
  const { days } = route.query
  const query = typeof days === 'string' ? `?days=${encodeURIComponent(days)}` : ''
  return `/package-stats/${packageName.value}/v/{version}${query}`
})

useSeoMeta({
  title: () => t('pypi_stats.page_title', { name: packageName.value, version: version.value }),
  description: () =>
    t('pypi_stats.page_description', { name: packageName.value, version: version.value }),
})
</script>

<template>
  <main class="flex-1 flex flex-col min-h-0">
    <PackageHeader
      :pkg
      :package-name="packageName"
      :resolved-version="version"
      :display-version="release"
      :latest-version="latestVersion"
      :version-url-pattern="versionUrlPattern"
      page="stats"
    />
    <div class="container w-full pt-4 pb-8">
      <div v-if="error?.statusCode === 404" class="py-20 text-center" role="alert">
        <p class="text-fg-muted mb-4">{{ $t('pypi_stats.load_error') }}</p>
        <LinkBase variant="button-secondary" :to="packageRoute(packageName)">
          {{ $t('code.back_to_package') }}
        </LinkBase>
      </div>
      <div v-else class="max-w-4xl">
        <PypiStats :key="projectName" :name="projectName" trends />
        <PypiWheelCoverage
          v-if="release"
          :key="`${projectName}@${version}`"
          :name="projectName"
          :version
          :requires-python="release.engines?.python"
        />
        <div
          v-else
          role="status"
          class="flex flex-wrap items-center gap-2 border-t border-border py-3 text-sm"
        >
          <template v-if="error">
            {{ $t('pypi_stats.load_error') }}
            <ButtonBase size="sm" class="min-h-11 sm:min-h-8" @click="refresh()">{{
              $t('common.retry')
            }}</ButtonBase>
          </template>
          <template v-else-if="pkg">{{ $t('pypi_distributions.empty') }}</template>
          <template v-else>{{ $t('common.loading') }}</template>
        </div>
      </div>
    </div>
  </main>
</template>
