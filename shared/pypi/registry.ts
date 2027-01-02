import { eq } from '@renovatebot/pep440'
import type { ResolutionEnvironment } from '../types/dependency-resolution'
import { PYPI_BASE } from '../utils/constants'
import { isPypiPrerelease, normalizePypiName } from '../utils/pypi'
import {
  compareBuilds,
  parseCompatibleWheel,
  supportsPython,
  UnsupportedMetadataError,
  type Wheel,
} from './environment'
import { parseCoreMetadata } from './requirements'
import type { Candidate, LoadCandidates } from './resolver'

interface IndexFile {
  'filename': string
  'url': string
  'requires-python'?: string | null
  'core-metadata'?: boolean | Record<string, string>
  'upload-time'?: string
  'yanked'?: boolean | string
}

const DAY_MS = 24 * 60 * 60 * 1000

function memoize<Value>(load: (key: string) => Promise<Value>): (key: string) => Promise<Value> {
  const values = new Map<string, Promise<Value>>()
  return key => {
    const value = values.get(key) ?? load(key)
    values.set(key, value)
    return value
  }
}

/**
 * Reads the public PyPI index and wheel metadata files. Never downloads or builds distributions.
 * Share one registry between resolutions of the same environment to reuse its responses.
 */
export function createPypiRegistry(
  environment: ResolutionEnvironment,
  request: (url: string, headers?: Record<string, string>) => Promise<Response>,
): LoadCandidates {
  const cutoff = Date.parse(environment.date) + DAY_MS

  const loadMetadata = memoize(async url => {
    const response = await request(`${url}.metadata`)
    if (!response.ok) throw new Error(`Metadata request failed: ${response.status}`)
    return parseCoreMetadata(await response.text())
  })

  return memoize(async name => {
    const response = await request(`${PYPI_BASE}/simple/${name}/`, {
      Accept: 'application/vnd.pypi.simple.v1+json',
    })
    if (response.status === 404) return []
    if (!response.ok) throw new Error(`Index request failed: ${response.status}`)
    const { files }: { files: IndexFile[] } = await response.json()

    const candidates = new Map<string, Candidate & Wheel>()
    for (const file of files) {
      const wheel = parseCompatibleWheel(file.filename, environment)
      if (!wheel || !supportsPython(environment.python, file['requires-python'])) continue
      const uploaded = file['upload-time']
      if (!uploaded || Date.parse(uploaded) >= cutoff) continue
      const current = candidates.get(wheel.version)
      if (current && (current.rank - wheel.rank || compareBuilds(wheel.build, current.build)) <= 0)
        continue
      candidates.set(wheel.version, {
        ...wheel,
        isPrerelease: isPypiPrerelease(wheel.version),
        isYanked: Boolean(file.yanked) || file.yanked === '',
        async loadRequirements() {
          if (!file['core-metadata'])
            throw new UnsupportedMetadataError(`No metadata file for ${file.filename}`)
          const metadata = await loadMetadata(file.url)
          if (
            normalizePypiName(metadata.name ?? '') !== name ||
            !metadata.version ||
            !eq(metadata.version, wheel.version)
          )
            throw new UnsupportedMetadataError(`Unexpected metadata for ${file.filename}`)
          return metadata.requirements
        },
      })
    }
    return [...candidates.values()]
  })
}
