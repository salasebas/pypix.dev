import type { SlimPackument, SlimPackumentVersion } from '#shared/types/npm-registry'

import { normalizePypiName, RECENT_VERSIONS_COUNT } from '#shared/utils/pypi'

export interface PypiProjectFile {
  filename?: string
  packagetype?: string
  python_version?: string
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
    classifiers?: string[]
  }
  releases?: Record<string, PypiProjectFile[]>
  urls?: PypiProjectFile[]
  vulnerabilities?: Array<{ id?: string }>
}

export { normalizePypiName as getPypiProjectCacheKey }

function getReleasePublishedAt(files: PypiProjectFile[]): string {
  let latest = ''
  for (const file of files) {
    const uploaded = file.upload_time_iso_8601 ?? file.upload_time
    if (uploaded && uploaded > latest) latest = uploaded
  }
  return latest
}

export function getReleaseYankedReason(files: PypiProjectFile[] | undefined): string | undefined {
  const yankedFile = files?.find(file => file.yanked)
  if (!yankedFile) return undefined
  return yankedFile.yanked_reason?.trim() || 'Yanked release'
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

function normalizeKeywords(keywords: string | string[] | undefined): string[] | undefined {
  const values = Array.isArray(keywords) ? keywords : (keywords ?? '').split(',')
  const normalized = values.map(keyword => keyword.trim()).filter(Boolean)
  return normalized.length ? normalized : undefined
}

function getProjectUrl(
  urls: Record<string, string> | undefined,
  names: string[],
): string | undefined {
  if (!urls) return undefined
  const entries = Object.entries(urls)
  for (const name of names) {
    const found = entries.find(([key]) => key.toLowerCase() === name.toLowerCase())
    if (found?.[1]) return found[1]
  }
  return undefined
}

function normalizeRepositoryUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  if (url.startsWith('git+')) return url
  if (url.includes('github.com') && !url.endsWith('.git')) return `git+${url}.git`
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

export function transformPypiProject(
  project: PypiProjectJson,
  requestedVersion?: string | null,
  history: 'recent' | 'all' = 'recent',
  release?: PypiProjectJson,
): SlimPackument {
  const info = release?.info ?? project.info
  const latestVersion = project.info.version
  const releases =
    release?.urls && requestedVersion
      ? { ...project.releases, [requestedVersion]: release.urls }
      : (project.releases ?? {})
  const selectedVersion =
    requestedVersion && requestedVersion !== 'latest' ? requestedVersion : latestVersion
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
  const repositoryUrl = normalizeRepositoryUrl(
    getProjectUrl(info.project_urls, ['Repository', 'Source', 'Source Code', 'Code']),
  )
  const homepage =
    getProjectUrl(info.project_urls, ['Homepage', 'Home']) || info.home_page || undefined
  const bugsUrl = getProjectUrl(info.project_urls, ['Issues', 'Tracker', 'Bug Tracker'])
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
        unpackedSize: selectedFile?.size,
        integrity: selectedFile?.digests?.sha256
          ? `sha256-${selectedFile.digests.sha256}`
          : undefined,
        signatures: [],
      },
    } as unknown as SlimPackumentVersion
  }

  return {
    '_id': info.name,
    'name': info.name,
    'description': info.summary || undefined,
    'dist-tags': latestVersion ? { latest: latestVersion } : {},
    time,
    'author': createPerson(info.author, info.author_email),
    'maintainers': createPerson(info.maintainer, info.maintainer_email)
      ? [createPerson(info.maintainer, info.maintainer_email)!]
      : undefined,
    'license': info.license_expression || info.license || undefined,
    homepage,
    keywords,
    'repository': repositoryUrl ? { type: 'git', url: repositoryUrl } : undefined,
    'bugs': bugsUrl ? { url: bugsUrl } : undefined,
    'requestedVersion': requestedVersionData,
    versions,
  }
}
