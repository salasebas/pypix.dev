import type { PypiRelease } from '#shared/types/pypi-release'
import { getPypiRequirements } from '#shared/pypi/requirements'
import { getSafeHttpUrl } from '#shared/utils/url'
import { parseRepositoryInfo } from '#shared/utils/git-providers'
import type { SlimPackument, SlimPackumentVersion } from '#shared/types/npm-registry'

import { normalizePypiName, RECENT_VERSIONS_COUNT } from '#shared/utils/pypi'

export interface PypiProjectFile {
  filename?: string
  packagetype?: string
  python_version?: string
  requires_python?: string | null
  size?: number
  upload_time?: string
  upload_time_iso_8601?: string
  url?: string
  digests?: {
    sha256?: string
    md5?: string
    blake2b_256?: string
  }
  yanked?: boolean
  yanked_reason?: string | null
}

export interface PypiProjectJson {
  info: {
    name: string
    version: string
    summary?: string
    description?: string
    description_content_type?: string
    home_page?: string
    project_urls?: Record<string, string>
    author?: string
    author_email?: string
    maintainer?: string
    maintainer_email?: string
    license?: string
    license_expression?: string
    keywords?: string | string[]
    requires_python?: string
    classifiers?: string[] | null
    platform?: string | string[] | null
    license_files?: string[] | null
    dynamic?: string[] | null
    provides_extra?: string[] | null
    requires_dist?: string[] | null
  }
  releases?: Record<string, PypiProjectFile[]>
  urls?: PypiProjectFile[]
  ownership?: PypiRelease['ownership']
  vulnerabilities?: Array<{
    id: string
    aliases?: string[]
    fixed_in?: string[]
    link?: string
    summary?: string | null
    details?: string
    withdrawn?: string | null
  }> | null
}

export { normalizePypiName as getPypiProjectCacheKey }

export function getReleasePublishedAt(files: PypiProjectFile[]): string {
  let earliest = ''
  for (const file of files) {
    const uploaded = file.upload_time_iso_8601 ?? file.upload_time
    if (uploaded && (!earliest || uploaded < earliest)) earliest = uploaded
  }
  return earliest
}

export function getReleaseYankedReason(files: PypiProjectFile[] | undefined): string | undefined {
  if (!files?.length || !files.every(file => file.yanked)) return undefined
  return files.find(file => file.yanked_reason?.trim())?.yanked_reason?.trim() || 'Yanked release'
}

export function compactPypiProject(project: PypiProjectJson) {
  if (!project.releases) return
  for (const [version, files] of Object.entries(project.releases)) {
    if (!files.length || version === project.info.version) continue
    const reason = getReleaseYankedReason(files)
    project.releases[version] = [
      {
        upload_time: getReleasePublishedAt(files),
        ...(reason && { yanked: true, yanked_reason: reason }),
      },
    ]
  }
}

function pickDistributionFile(files: PypiProjectFile[] | undefined): PypiProjectFile | undefined {
  if (!files?.length) return undefined
  return (
    files.find(file => !file.yanked && file.packagetype === 'sdist') ??
    files.find(file => !file.yanked && file.packagetype === 'bdist_wheel') ??
    files.find(file => !file.yanked)
  )
}

function normalizeKeywords(keywords: string | string[] | null | undefined): string[] | undefined {
  const values = Array.isArray(keywords) ? keywords : (keywords ?? '').split(',')
  const normalized = values.map(keyword => keyword.trim()).filter(Boolean)
  return normalized.length ? normalized : undefined
}

function normalizeProjectLabel(label: string) {
  return label.replace(/[\p{ASCII}&&[\s\p{Punctuation}\p{Symbol}]]/gv, '').toLowerCase()
}

function* matchingProjectUrls(urls: Record<string, string> | undefined, names: string[]) {
  const entries = Object.entries(urls ?? {})
  for (const label of names.map(normalizeProjectLabel)) {
    for (const [key, url] of entries) {
      if (normalizeProjectLabel(key) === label) yield url
    }
  }
}

function normalizeRepositoryUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  const parsed = new URL(url)
  if (parsed.hostname === 'github.com' && !parsed.pathname.endsWith('.git')) {
    parsed.pathname = parsed.pathname.replace(/\/$/, '') + '.git'
    return `git+${parsed.href}`
  }
  return url
}

function createPerson(
  name?: string,
  email?: string,
): { name?: string; email?: string } | undefined {
  const trimmedName = name?.trim()
  const trimmedEmail = email?.trim()
  if (!trimmedName && !trimmedEmail) return undefined
  return {
    ...(trimmedName && { name: trimmedName }),
    ...(trimmedEmail && { email: trimmedEmail }),
  }
}

function groupAdvisories(records: PypiProjectJson['vulnerabilities']): PypiRelease['advisories'] {
  if (!records) return null
  const groups = new Map<string, Set<(typeof records)[number]>>()
  for (const record of records) {
    const ids = [record.id, ...(record.aliases ?? [])]
    const group = new Set([record])
    for (const id of ids) {
      for (const match of groups.get(id) ?? []) group.add(match)
    }
    for (const item of group) {
      groups.set(item.id, group)
      for (const alias of item.aliases ?? []) groups.set(alias, group)
    }
  }
  return [...new Set(groups.values())].flatMap(group => {
    const sources = [...group]
    const active = sources.filter(source => !source.withdrawn)
    if (!active.length) return []
    return {
      ids: [...new Set(sources.flatMap(source => [source.id, ...(source.aliases ?? [])]))],
      summary:
        active.find(source => source.summary)?.summary ??
        active
          .find(source => source.details)
          ?.details?.replace(/^#+ .*\n/, '')
          .split('\n\n')[0] ??
        null,
      fixedIn: [...new Set(active.flatMap(source => source.fixed_in ?? []))],
      sources: sources.map(source => ({
        id: source.id,
        link: getSafeHttpUrl(source.link),
        withdrawn: source.withdrawn ?? null,
      })),
    }
  })
}

function projectUrls(info: PypiProjectJson['info']): Record<string, string> {
  return Object.fromEntries(
    Object.entries(info.project_urls ?? {}).flatMap(([label, value]) => {
      const url = getSafeHttpUrl(value?.replace(/^git\+/, ''))
      return url ? [[label, url] as const] : []
    }),
  )
}

const repositoryLabels = ['Repository', 'Source', 'Source Code', 'Code', 'GitHub']
const homepageLabels = ['Homepage', 'Home']

const changelogLabels = [
  'Changelog',
  'Change Log',
  'Changes',
  'Release Notes',
  'Releases',
  'History',
  "What's New",
  'News',
]

export function findPypiRepositoryUrl(info: PypiProjectJson['info']): string | undefined {
  const urls = projectUrls(info)
  const sources = [...matchingProjectUrls(urls, repositoryLabels)]
  const homepages = [
    ...matchingProjectUrls(urls, [...homepageLabels, 'Project']),
    getSafeHttpUrl(info.home_page) ?? '',
  ]
  return (
    sources.find(url => parseRepositoryInfo(url)) ??
    sources[0] ??
    homepages.find(url => parseRepositoryInfo(url))
  )
}

export function getPypiRepositoryInfo(info: PypiProjectJson['info']) {
  return parseRepositoryInfo(findPypiRepositoryUrl(info))
}

function releaseMetadata(
  release: PypiProjectJson,
  ownership: PypiRelease['ownership'],
  file?: PypiProjectFile,
): PypiRelease {
  const { info } = release
  const urls = projectUrls(info)
  const homepage = getSafeHttpUrl(info.home_page)
  if (homepage && !Object.values(urls).includes(homepage)) urls.Homepage ??= homepage
  return {
    distributionSize: file?.size,
    distributionFilename: file?.filename,
    requirements: getPypiRequirements(info.requires_dist),
    extras: info.provides_extra ?? [],
    urls,
    classifiers: info.classifiers ?? [],
    platforms: normalizeKeywords(info.platform) ?? [],
    licenseFiles: info.license_files ?? [],
    licenseExpression: info.license_expression ?? null,
    dynamic: info.dynamic ?? [],
    contentType: info.description_content_type ?? null,
    ownership,
    advisories: groupAdvisories(release.vulnerabilities),
  }
}

export function transformPypiProject(
  project: PypiProjectJson,
  requestedVersion?: string | null,
  history: 'recent' | 'all' = 'recent',
  release?: PypiProjectJson,
): SlimPackument {
  const latestVersion = project.info.version
  const selectedVersion =
    requestedVersion && requestedVersion !== 'latest' ? requestedVersion : latestVersion
  const selected = release ?? (selectedVersion === latestVersion ? project : undefined)
  const info: PypiProjectJson['info'] = selected?.info ?? {
    name: project.info.name,
    version: selectedVersion,
  }
  const selectedUrls = release?.urls ?? (selected?.urls?.length ? selected.urls : undefined)
  const releases = selectedUrls
    ? { ...project.releases, [selectedVersion]: selectedUrls }
    : (project.releases ?? {})
  const sortedReleases = Object.entries(releases)
    .filter(([, files]) => files.length > 0)
    .map(([version, files]) => ({ version, publishedAt: getReleasePublishedAt(files) }))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))

  const time: SlimPackument['time'] = {}
  const versions: SlimPackument['versions'] = {}
  for (const [index, { version, publishedAt }] of sortedReleases.entries()) {
    if (publishedAt) {
      time.modified ??= publishedAt
      time.created = publishedAt
    }
    if (
      history === 'recent' &&
      index >= RECENT_VERSIONS_COUNT &&
      version !== latestVersion &&
      version !== selectedVersion
    )
      continue
    if (publishedAt) time[version] = publishedAt
    const deprecated = getReleaseYankedReason(releases[version])
    versions[version] = {
      version,
      tags: [],
      hasProvenance: false,
      trustLevel: 'none',
      deprecated,
    }
  }

  const selectedFiles = Object.hasOwn(releases, selectedVersion)
    ? releases[selectedVersion]
    : undefined
  const selectedFile = pickDistributionFile(selectedFiles)
  const pypi =
    selected && selectedFiles?.length
      ? releaseMetadata(selected, project.ownership ?? null, selectedFile)
      : undefined
  const maintainer = createPerson(info.maintainer, info.maintainer_email)
  const repository = pypi && findPypiRepositoryUrl(info)
  const repositoryUrl = normalizeRepositoryUrl(repository)
  const [homepage] = matchingProjectUrls(pypi?.urls, homepageLabels)
  const [documentation] = matchingProjectUrls(pypi?.urls, ['Documentation', 'Docs'])
  const [changelog] = matchingProjectUrls(pypi?.urls, changelogLabels)
  const [bugsUrl] = matchingProjectUrls(pypi?.urls, ['Issues', 'Tracker', 'Bug Tracker'])
  const keywords = normalizeKeywords(info.keywords)

  let requestedVersionData: SlimPackumentVersion | null = null
  if (selectedFiles?.length) {
    const deprecated = getReleaseYankedReason(selectedFiles)
    requestedVersionData = {
      _id: `${info.name}@${selectedVersion}`,
      _npmVersion: '',
      name: info.name,
      version: selectedVersion,
      deprecated,
      description: info.summary || undefined,
      keywords,
      homepage,
      repository: repositoryUrl ? { type: 'git', url: repositoryUrl } : undefined,
      bugs: bugsUrl ? { url: bugsUrl } : undefined,
      engines: info.requires_python ? { python: info.requires_python } : undefined,
      dist: {
        shasum: selectedFile?.digests?.sha256 ?? '',
        tarball: selectedFile?.url ?? '',
        fileCount: selectedFiles.length,
        signatures: [],
      },
    }
  }

  return {
    pypi,
    '_id': info.name,
    'name': info.name,
    'description': info.summary || undefined,
    'dist-tags': latestVersion ? { latest: latestVersion } : {},
    time,
    'author': createPerson(info.author, info.author_email),
    'maintainers': maintainer ? [maintainer] : undefined,
    'license': info.license_expression || info.license || undefined,
    homepage,
    documentation,
    changelog,
    keywords,
    'repository': repositoryUrl ? { type: 'git', url: repositoryUrl } : undefined,
    'bugs': bugsUrl ? { url: bugsUrl } : undefined,
    'requestedVersion': requestedVersionData,
    versions,
  }
}
