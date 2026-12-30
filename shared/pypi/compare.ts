import { diff as semverDiff } from 'semver'
import type {
  CompareResponse,
  DependencyChange,
  FileChange,
  FileDiffResponse,
} from '../types/compare'
import { createDiff, type DiffOptions } from '../utils/diff'
import { normalizePypiName } from '../utils/pypi'
import {
  ArchiveError,
  readPypiEntry,
  stripArchiveRoot,
  type PypiArchiveEntry,
  type PypiDistributionKind,
} from './archive'
import { getPypiRequirements, normalizePypiConstraint } from './requirements'

const MAX_LISTED_FILES = 2000

export interface PypiComparedRelease {
  version: string
  requiresDist: string[] | null | undefined
  entries: PypiArchiveEntry[]
}

function listFiles(entries: PypiArchiveEntry[]) {
  const files = stripArchiveRoot(entries)
  const wheel = files
    .map(({ path }) => path.match(/^([^/-]+)-[^/]+(?=\.dist-info\/WHEEL$)/))
    .find(Boolean)
  return new Map(
    files.map(entry => {
      const { path } = entry
      const versioned =
        wheel && ['.dist-info/', '.data/'].some(dir => path.startsWith(wheel[0] + dir))
      return [versioned ? wheel[1] + path.slice(wheel[0].length) : path, entry]
    }),
  )
}

function compareFiles(
  from: Map<string, PypiArchiveEntry>,
  to: Map<string, PypiArchiveEntry>,
): FileChange[] {
  const changes: FileChange[] = []
  for (const [key, { path, size: newSize, crc32 }] of to) {
    const previous = from.get(key)
    if (!previous) {
      changes.push({ path, type: 'added', newSize })
    } else if (previous.size !== newSize || previous.crc32() !== crc32()) {
      changes.push({ path, type: 'modified', oldSize: previous.size, newSize })
    }
  }
  for (const [key, { path, size: oldSize }] of from) {
    if (!to.has(key)) changes.push({ path, type: 'removed', oldSize })
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path))
}

type DependencySection = DependencyChange['section']

function listConstraints(requiresDist: string[] | null | undefined, section: DependencySection) {
  const constraints = new Map<string, Set<string>>()
  for (const requirement of getPypiRequirements(requiresDist) ?? []) {
    if (!requirement.name) continue
    if (requirement.optional !== (section === 'optionalDependencies')) continue
    const key = normalizePypiName(requirement.name)
    const constraint = normalizePypiConstraint(requirement)
    constraints.set(key, (constraints.get(key) ?? new Set()).add(constraint))
  }
  return new Map(
    Array.from(constraints, ([name, values]) => [name, [...values].sort().join(' | ')]),
  )
}

function getSemverDiff(from: string, to: string): DependencyChange['semverDiff'] {
  const [cleanFrom, cleanTo] = [from, to].map(value =>
    value.replace(/^[~>=<]+/, '').replace(/;.*/, ''),
  )
  try {
    const result = semverDiff(cleanFrom!, cleanTo!)
    if (result === 'major' || result === 'minor' || result === 'patch') return result
    return result && 'prerelease'
  } catch {
    return null
  }
}

function compareRequirements(from: PypiComparedRelease, to: PypiComparedRelease) {
  return (['dependencies', 'optionalDependencies'] as const).flatMap(section => {
    const previous = listConstraints(from.requiresDist, section)
    const next = listConstraints(to.requiresDist, section)
    return [...new Set([...previous.keys(), ...next.keys()])]
      .sort((a, b) => a.localeCompare(b))
      .flatMap((name): DependencyChange[] => {
        const before = previous.get(name) ?? null
        const after = next.get(name) ?? null
        if (before === after) return []
        return [
          {
            name,
            section,
            from: before,
            to: after,
            type: !before ? 'added' : !after ? 'removed' : 'updated',
            semverDiff: before && after ? getSemverDiff(before, after) : null,
          },
        ]
      })
  })
}

export function comparePypiReleases(
  packageName: string,
  from: PypiComparedRelease,
  to: PypiComparedRelease,
  distribution: PypiDistributionKind = 'sdist',
): CompareResponse {
  const fromFiles = listFiles(from.entries)
  const toFiles = listFiles(to.entries)
  const changes = compareFiles(fromFiles, toFiles)
  const listed = changes.slice(0, MAX_LISTED_FILES)
  const truncated = listed.length < changes.length
  const only = (list: FileChange[], type: FileChange['type']) =>
    list.filter(change => change.type === type)

  return {
    package: packageName,
    from: from.version,
    to: to.version,
    distribution,
    files: {
      added: only(listed, 'added'),
      removed: only(listed, 'removed'),
      modified: only(listed, 'modified'),
    },
    dependencyChanges: compareRequirements(from, to),
    stats: {
      totalFilesFrom: fromFiles.size,
      totalFilesTo: toFiles.size,
      filesAdded: only(changes, 'added').length,
      filesRemoved: only(changes, 'removed').length,
      filesModified: only(changes, 'modified').length,
    },
    meta: {
      truncated,
      ...(truncated && {
        warnings: [`Showing the first ${MAX_LISTED_FILES} of ${changes.length} changed files`],
      }),
    },
  }
}

export function isBinary(data: Uint8Array) {
  return data.subarray(0, 1024).includes(0)
}

export async function diffPypiFile(
  from: PypiArchiveEntry[],
  to: PypiArchiveEntry[],
  path: string,
  options?: Partial<DiffOptions>,
) {
  const releases = [listFiles(to), listFiles(from)]
  const key = releases.flatMap(files => [...files]).find(([, entry]) => entry.path === path)?.[0]
  const [next, previous] = await Promise.all(
    releases.map(files => {
      const entry = key === undefined ? undefined : files.get(key)
      return entry && readPypiEntry(entry)
    }),
  )
  if (!previous && !next) throw new ArchiveError(404, 'File not found in either version')
  const type: FileDiffResponse['type'] = !previous ? 'add' : !next ? 'delete' : 'modify'
  const versions = [previous, next].map(data => data ?? new Uint8Array())
  if (versions.some(isBinary)) return { type, binary: true, hunks: [] }

  const [before, after] = versions.map(data => new TextDecoder().decode(data))
  return { type, hunks: createDiff(before!, after!, options) }
}
