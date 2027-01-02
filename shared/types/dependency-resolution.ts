import type { PlatformId, PythonVersion } from '../pypi/environment'

export interface ResolutionEnvironment {
  python: PythonVersion
  platform: PlatformId
  extras: string[]
  /** Last UTC day (YYYY-MM-DD) whose uploads are visible to the resolver. */
  date: string
}

export interface ResolvedRelease {
  name: string
  version: string
}

export type DependencyResolution =
  | { status: 'resolved'; packages: ResolvedRelease[] }
  | { status: 'unsatisfiable'; conflict: string }
  | { status: 'incomplete' }
