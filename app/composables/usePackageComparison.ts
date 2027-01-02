import type { SlimPackument, SlimVersion } from '#shared/types/npm-registry'
import type { ResolutionState } from './useDependencyResolution'
import { NO_DEPENDENCY_ID, comparisonRelease } from './useComparisonSelection'

/**
 * Special display values for the "no dependency" column.
 * These are explicit markers that get special rendering treatment.
 */
export const NoDependencyDisplay = {
  /** Display as "–" (en-dash) */
  DASH: '__display_dash__',
  /** Display as "Up to you!" with good status */
  UP_TO_YOU: '__display_up_to_you__',
} as const

export interface PackageComparisonData {
  release?: SlimPackument['pypi']
  package: ComparisonPackage
  downloads?: number
  /** Total likes from atproto */
  totalLikes?: number
  /** Compressed bytes, null for incompatible files, undefined when unknown. */
  packageSize?: number | null
  /** Number of direct dependencies */
  directDeps: number | null
  /** Install size data (fetched lazily) */
  installSize?: {
    selfSize: number
    totalSize: number
  }
  /** Resolved dependency graph, absent until the visitor requests it */
  resolution?: ResolutionState
  analysis?: PackageAnalysisResponse
  vulnerabilities?: {
    count: number
    severity?: { critical: number; high: number; moderate: number; low: number }
  }
  metadata?: {
    license?: string
    /**
     * Publish date of this version (ISO 8601 date-time string).
     * Uses `time[version]` from the registry, NOT `time.modified`.
     * For example, if the package was most recently published 3 years ago
     * but a maintainer was removed last week, this would show the '3 years ago' time.
     */
    lastUpdated?: string
    /** Creation date of the package (ISO 8601 date-time string) */
    createdAt?: string
    engines?: { node?: string; npm?: string; python?: string }
    deprecated?: string
    github?: {
      stars?: number
      issues?: number
    }
  }
  /** Whether this is a binary-only package (CLI without library entry points) */
  isBinaryOnly?: boolean
  /** Marks this as the "no dependency" column for special display */
  isNoDependency?: boolean
}

function distributionFormat(filename?: string) {
  if (!filename) return
  return (
    filename.match(/-([\w.]+-[\w.]+-[\w.]+)\.whl$/i)?.[1] ??
    filename.match(/\.(tar\.gz|tar\.bz2|tar\.xz|zip)$/i)?.[1]
  )
}

export function usePackageComparison(
  packageNames: MaybeRefOrGetter<string[]>,
  resolutions?: ReadonlyMap<string, ResolutionState>,
) {
  const { t } = useI18n()
  const numberFormatter = useNumberFormatter()
  const compactNumberFormatter = useCompactNumberFormatter()
  const bytesFormatter = useBytesFormatter()
  const packages = computed(() => toValue(packageNames))

  const cache = shallowReactive(new Map<string, PackageComparisonData | null>())
  const histories = shallowReactive(new Map<string, SlimVersion[]>())
  const pending = shallowReactive(new Set<string>())
  const status = computed(() => {
    if (!packages.value.length || import.meta.server) return 'idle'
    return packages.value.some(spec => pending.has(spec)) ? 'pending' : 'success'
  })

  const packagesData = computed(() => {
    const columns = packages.value.map(spec => {
      const data = cache.get(spec) ?? null
      const resolution = data && resolutions?.get(releaseKey(data.package))
      return resolution ? { ...data, resolution } : data
    })
    const formats = new Set(
      columns.flatMap(data =>
        data?.packageSize != null && !data.isNoDependency
          ? [distributionFormat(data.release?.distributionFilename)]
          : [],
      ),
    )
    if (formats.size > 1) {
      for (const [index, data] of columns.entries()) {
        if (data?.packageSize != null && !data.isNoDependency) {
          columns[index] = { ...data, packageSize: null }
        }
      }
    }
    return columns
  })

  async function fetchRelease(spec: string): Promise<PackageComparisonData | null> {
    const { name, version } = comparisonRelease(spec)
    const url = `/api/pypi/package/${encodeURIComponent(name)}`
    const pkgData = await $fetch<SlimPackument>(url, {
      query: { version, history: histories.has(name) ? undefined : 'all' },
      retry: 0,
    }).catch(() => null)
    if (!histories.has(name)) {
      let project = pkgData
      if (!project && version) {
        project = await $fetch<SlimPackument>(url, { query: { history: 'all' }, retry: 0 }).catch(
          () => null,
        )
      }
      if (project) {
        const releases = Object.values(project.versions).sort((a, b) =>
          (project.time[b.version] ?? '').localeCompare(project.time[a.version] ?? ''),
        )
        histories.set(name, releases)
      }
    }
    if (!pkgData) return null
    const selected = pkgData.requestedVersion?.version ?? pkgData['dist-tags']?.latest
    if (!selected || (version && version !== pkgData.requestedVersion?.version)) return null

    const repoInfo = parseRepositoryInfo(pkgData.repository)
    const isGitHub = repoInfo?.provider === 'github'
    const [likes, ghStars, ghIssues] = await Promise.all([
      $fetch<PackageLikes>(`/api/social/likes/${encodePackageName(name)}`).catch(() => null),
      isGitHub
        ? $fetch<{ repo: { stars: number } }>(
            `https://ungh.cc/repos/${repoInfo.owner}/${repoInfo.repo}`,
          )
            .then(res => (typeof res?.repo?.stars === 'number' ? res.repo.stars : null))
            .catch(() => null)
        : Promise.resolve(null),
      isGitHub
        ? $fetch<{ issues: number | null }>(`/api/github/issues/${repoInfo.owner}/${repoInfo.repo}`)
            .then(res => (typeof res?.issues === 'number' ? res.issues : null))
            .catch(() => null)
        : Promise.resolve(null),
    ])
    const versionData = pkgData.requestedVersion ?? pkgData.versions[selected]
    const engines = versionData && 'engines' in versionData ? versionData.engines : undefined

    const advisories = pkgData.pypi?.advisories
    return {
      package: {
        name: pkgData.name,
        version: selected,
        description: pkgData.description,
      },
      release: pkgData.pypi,
      packageSize: distributionFormat(pkgData.pypi?.distributionFilename)
        ? pkgData.pypi?.distributionSize
        : undefined,
      directDeps: pkgData.pypi?.requirements?.filter(item => !item.optional).length ?? null,
      vulnerabilities: advisories ? { count: advisories.length } : undefined,
      metadata: {
        license: pkgData.license,
        lastUpdated: pkgData.time?.[selected],
        createdAt: pkgData.time?.created,
        engines,
        github: {
          stars: ghStars ?? undefined,
          issues: ghIssues ?? undefined,
        },
      },
      totalLikes: likes?.totalLikes,
    }
  }

  async function loadColumn(spec: string) {
    if (cache.has(spec) || pending.has(spec)) return
    if (spec === NO_DEPENDENCY_ID) {
      cache.set(spec, createNoDependencyData())
      return
    }
    pending.add(spec)
    try {
      cache.set(spec, await fetchRelease(spec))
    } finally {
      pending.delete(spec)
    }
  }

  if (import.meta.client) {
    watch(
      packages,
      (specs, previous) => {
        for (const spec of previous ?? []) {
          if (!specs.includes(spec) && cache.get(spec) === null) cache.delete(spec)
        }
        for (const spec of specs) void loadColumn(spec)
      },
      { immediate: true },
    )
  }

  // Compute values for each facet
  function getFacetValues(facet: ComparisonFacet): (FacetValue | null)[] {
    if (!packagesData.value || packagesData.value.length === 0) return []

    return packagesData.value.map(pkg => {
      if (!pkg) return null

      return computeFacetValue(
        facet,
        pkg,
        numberFormatter.value.format,
        compactNumberFormatter.value.format,
        bytesFormatter.format,
        t,
      )
    })
  }

  // Check if a specific column (package) is loading
  function isColumnLoading(index: number): boolean {
    const name = packages.value[index]
    return name ? pending.has(name) : false
  }

  return {
    packagesData,
    histories,
    status,
    getFacetValues,
    isColumnLoading,
  }
}

/**
 * Creates mock data for the "What Would James Do?" comparison column.
 * This represents the baseline of having no dependency at all.
 *
 * Uses explicit display markers (NoDependencyDisplay) instead of undefined
 * to clearly indicate intentional special values vs missing data.
 */
function createNoDependencyData(): PackageComparisonData {
  return {
    package: {
      name: NO_DEPENDENCY_ID,
      version: '',
      description: undefined,
    },
    isNoDependency: true,
    downloads: undefined,
    totalLikes: undefined,
    packageSize: 0,
    directDeps: 0,
    installSize: {
      selfSize: 0,
      totalSize: 0,
    },
    resolution: { status: 'resolved', packages: [] },
    analysis: undefined,
    vulnerabilities: undefined,
    metadata: {
      license: NoDependencyDisplay.DASH,
      lastUpdated: NoDependencyDisplay.UP_TO_YOU,
      engines: undefined,
      deprecated: undefined,
    },
  }
}

/**
 * Converts a special display marker to its FacetValue representation.
 */
function resolveNoDependencyDisplay(
  marker: string,
  t: (key: string) => string,
): { display: string; status: FacetValue['status'] } | null {
  switch (marker) {
    case NoDependencyDisplay.DASH:
      return { display: '–', status: 'neutral' }
    case NoDependencyDisplay.UP_TO_YOU:
      return { display: t('compare.facets.values.up_to_you'), status: 'good' }
    default:
      return null
  }
}

function computeFacetValue(
  facet: ComparisonFacet,
  data: PackageComparisonData,
  formatNumber: (num: number) => string,
  formatCompactNumber: (num: number) => string,
  formatBytes: (num: number) => string,
  t: (key: string, params?: Record<string, unknown>) => string,
): FacetValue | null {
  const { isNoDependency } = data

  switch (facet) {
    case 'downloads': {
      if (data.downloads === undefined) {
        if (isNoDependency) return { raw: 0, display: '–', status: 'neutral' }
        return null
      }
      return {
        raw: data.downloads,
        display: formatCompactNumber(data.downloads),
        status: 'neutral',
      }
    }
    case 'totalLikes': {
      if (data.totalLikes === undefined) return null
      return {
        raw: data.totalLikes,
        display: formatCompactNumber(data.totalLikes),
        status: 'neutral',
      }
    }
    case 'packageSize': {
      // A size of zero is valid
      if (data.packageSize == null) {
        return {
          raw: null,
          display: t(
            data.packageSize === null
              ? 'compare.facets.values.incompatible'
              : 'compare.facets.values.unknown',
          ),
          tooltip: data.release?.distributionFilename,
          status: 'muted',
        }
      }
      return {
        raw: data.packageSize,
        display: formatBytes(data.packageSize),
        tooltip: data.release?.distributionFilename,
        status: data.packageSize > 5 * 1024 * 1024 ? 'warning' : 'neutral',
      }
    }
    case 'installSize': {
      // A size of zero is valid
      if (data.installSize == null) return null
      return {
        raw: data.installSize.totalSize,
        display: formatBytes(data.installSize.totalSize),
        status: data.installSize.totalSize > 50 * 1024 * 1024 ? 'warning' : 'neutral',
      }
    }
    case 'moduleFormat': {
      if (!data.analysis) {
        if (isNoDependency)
          return {
            raw: 'up-to-you',
            display: t('compare.facets.values.up_to_you'),
            status: 'good',
          }
        return null
      }
      const format = data.analysis.moduleFormat
      return {
        raw: format,
        display: format === 'dual' ? 'ESM + CJS' : format.toUpperCase(),
        status: format === 'esm' || format === 'dual' ? 'good' : 'neutral',
      }
    }
    case 'types': {
      if (data.isBinaryOnly) {
        return {
          raw: 'binary',
          display: 'N/A',
          status: 'muted',
          tooltip: t('compare.facets.binary_only_tooltip'),
        }
      }
      if (!data.analysis) {
        if (isNoDependency)
          return {
            raw: 'up-to-you',
            display: t('compare.facets.values.up_to_you'),
            status: 'good',
          }
        return null
      }
      const types = data.analysis.types
      return {
        raw: types.kind,
        display:
          types.kind === 'included'
            ? t('compare.facets.values.types_included')
            : types.kind === '@types'
              ? '@types'
              : t('compare.facets.values.types_none'),
        status: types.kind === 'included' ? 'good' : types.kind === '@types' ? 'info' : 'bad',
      }
    }
    case 'engines': {
      const engines = data.metadata?.engines
      if (engines?.python) {
        return {
          raw: engines.python,
          display: `Python ${engines.python}`,
          status: 'neutral',
        }
      }
      if (!engines?.node) {
        if (isNoDependency)
          return {
            raw: 'up-to-you',
            display: t('compare.facets.values.up_to_you'),
            status: 'good',
          }
        return {
          raw: null,
          display: t('compare.facets.values.unknown'),
          status: 'neutral',
        }
      }
      return {
        raw: engines.node,
        display: `Node.js ${engines.node}`,
        status: 'neutral',
      }
    }
    case 'extras': {
      if (isNoDependency) return { raw: null, display: '–' }
      const { extras, requirements } = data.release ?? {}
      if (
        !extras ||
        (!extras.length && (!requirements || requirements.some(item => item.optional)))
      )
        return { raw: null, display: t('compare.facets.values.unknown'), status: 'muted' }
      return { raw: extras, display: extras.join(', ') || t('compare.facets.values.none') }
    }
    case 'vulnerabilities': {
      if (isNoDependency) return { raw: 0, display: '–' }
      const count = data.vulnerabilities?.count
      if (count == null)
        return { raw: null, display: t('compare.facets.values.unknown'), status: 'muted' }
      return {
        raw: count,
        display: formatNumber(count),
        status: count === 0 ? 'neutral' : 'warning',
      }
    }
    case 'lastUpdated': {
      const lastUpdated = data.metadata?.lastUpdated
      const resolved = lastUpdated ? resolveNoDependencyDisplay(lastUpdated, t) : null
      if (resolved) return { raw: 0, ...resolved }
      if (!lastUpdated) return null
      const date = new Date(lastUpdated)
      return {
        raw: date.getTime(),
        display: lastUpdated,
        status: isStale(date) ? 'warning' : 'neutral',
        type: 'date',
      }
    }
    case 'license': {
      const license = data.metadata?.license
      const resolved = license ? resolveNoDependencyDisplay(license, t) : null
      if (resolved) return { raw: null, ...resolved }
      if (!license) {
        if (isNoDependency) return { raw: null, display: '–', status: 'neutral' }
        return {
          raw: null,
          display: t('compare.facets.values.unknown'),
          status: 'warning',
        }
      }
      return {
        raw: license,
        display: license,
        status: 'neutral',
      }
    }
    case 'dependencies': {
      const depCount = data.directDeps
      if (depCount == null)
        return { raw: null, display: t('compare.facets.values.unknown'), status: 'muted' }
      return {
        raw: depCount,
        display: formatNumber(depCount),
        status: depCount > 10 ? 'warning' : 'neutral',
      }
    }
    case 'deprecated': {
      const isDeprecated = !!data.metadata?.deprecated
      return {
        raw: isDeprecated,
        display: isDeprecated
          ? t('compare.facets.values.deprecated')
          : t('compare.facets.values.not_deprecated'),
        status: isDeprecated ? 'bad' : 'good',
      }
    }
    case 'totalDependencies': {
      switch (data.resolution?.status) {
        case 'resolved': {
          const count = data.resolution.packages.length
          return {
            raw: count,
            display: formatNumber(count),
            status: count > 50 ? 'warning' : 'neutral',
          }
        }
        case 'unsatisfiable':
          return { raw: null, display: t('compare.resolution.no_solution'), status: 'muted' }
        case 'incomplete':
          return { raw: null, display: t('compare.resolution.incomplete'), status: 'muted' }
        default:
          return { raw: null, display: t('compare.resolution.not_calculated'), status: 'muted' }
      }
    }
    case 'githubStars': {
      const stars = data.metadata?.github?.stars
      if (stars == null) return null
      return {
        raw: stars,
        display: formatCompactNumber(stars),
        status: 'neutral',
      }
    }
    case 'githubIssues': {
      const issues = data.metadata?.github?.issues
      if (issues == null) return null
      return {
        raw: issues,
        display: formatCompactNumber(issues),
        status: 'neutral',
      }
    }
    case 'createdAt': {
      const createdAt = data.metadata?.createdAt
      if (!createdAt) return null
      return {
        raw: createdAt,
        display: createdAt,
        type: 'date',
      }
    }
    default: {
      return null
    }
  }
}

function isStale(date: Date): boolean {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffYears = diffMs / (1000 * 60 * 60 * 24 * 365)
  return diffYears > 2 // Considered stale if not updated in 2+ years
}
