import { hash } from 'ohash'
import { normalizePypiName } from '#shared/utils/pypi'
import {
  getReleasePublishedAt,
  getReleaseYankedReason,
  type PypiProjectJson,
} from '#server/utils/pypi-package'

export interface PypiTimelineOptions {
  offset: number
  limit: number
}

export function getPypiTimelinePage(name: string, query: Record<string, unknown>) {
  const offset = Math.max(0, Math.trunc(Number(query.offset)) || 0)
  const limit = Math.max(1, Math.min(100, Math.trunc(Number(query.limit)) || 25))
  return { offset, limit, key: hash(['pypi-timeline', normalizePypiName(name), offset, limit]) }
}

export interface PypiTimelineVersion {
  version: string
  time: string
  tags: string[]
  yanked?: boolean
  yankedReason?: string
}

export interface PypiTimelineResponse {
  versions: PypiTimelineVersion[]
  total: number
}

export function buildPypiTimeline(
  project: PypiProjectJson,
  options: PypiTimelineOptions,
): PypiTimelineResponse {
  const latestVersion = project.info.version
  const allVersions: PypiTimelineVersion[] = Object.entries(project.releases ?? {})
    .flatMap(([version, files]) => {
      const time = getReleasePublishedAt(files)
      if (!time) return []
      const entry: PypiTimelineVersion = {
        version,
        time,
        tags: version === latestVersion ? ['latest'] : [],
      }
      const yankedReason = getReleaseYankedReason(files)
      if (yankedReason) {
        entry.yanked = true
        entry.yankedReason = yankedReason
      }
      return [entry]
    })
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))

  return {
    versions: allVersions.slice(options.offset, options.offset + options.limit),
    total: allVersions.length,
  }
}
