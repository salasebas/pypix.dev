import { satisfies, validRange } from '@renovatebot/pep440'
import type { ResolutionEnvironment } from '../types/dependency-resolution'
import { normalizePypiName } from '../utils/pypi'

export const PYTHON_VERSIONS = ['3.15', '3.14', '3.13', '3.12', '3.11', '3.10'] as const
export type PythonVersion = (typeof PYTHON_VERSIONS)[number]

const MANYLINUX_ALIASES: Record<string, number> = {
  manylinux1: 5,
  manylinux2010: 12,
  manylinux2014: 17,
}
const MAX_GLIBC_MINOR = 28
const MAX_MACOS_MAJOR = 13
const MAX_PYTHON_PATCH = 30

/** Targets match the defaults uv uses for the `uvPlatform` value. */
export const PLATFORMS = {
  linux: {
    label: 'Linux x86-64',
    uvPlatform: 'x86_64-manylinux_2_28',
    markers: {
      os_name: 'posix',
      sys_platform: 'linux',
      platform_system: 'Linux',
      platform_machine: 'x86_64',
    },
    rankTag(tag: string) {
      if (tag === 'linux_x86_64') return MAX_GLIBC_MINOR * 2
      const [, alias = '', minor] = tag.match(/^(manylinux(?:_2_(\d+)|\d+))_x86_64$/) ?? []
      const age = MAX_GLIBC_MINOR - (minor ? Number(minor) : (MANYLINUX_ALIASES[alias] ?? Infinity))
      return age < 0 ? Infinity : age * 2 + Number(!minor)
    },
  },
  macos: {
    label: 'macOS ARM64',
    uvPlatform: 'aarch64-apple-darwin',
    markers: {
      os_name: 'posix',
      sys_platform: 'darwin',
      platform_system: 'Darwin',
      platform_machine: 'arm64',
    },
    rankTag(tag: string) {
      const [, major, minor, architecture] =
        tag.match(/^macosx_(\d+)_(\d+)_(arm64|universal2)$/) ?? []
      const isUniversal = architecture === 'universal2'
      if (major === '10') return isUniversal ? MAX_MACOS_MAJOR * 2 - Number(minor) : Infinity
      const age = MAX_MACOS_MAJOR - Number(major ?? Infinity)
      return age < 0 || minor !== '0' ? Infinity : age * 2 + Number(isUniversal)
    },
  },
  windows: {
    label: 'Windows x86-64',
    uvPlatform: 'x86_64-pc-windows-msvc',
    markers: {
      os_name: 'nt',
      sys_platform: 'win32',
      platform_system: 'Windows',
      platform_machine: 'AMD64',
    },
    rankTag: (tag: string) => (tag === 'win_amd64' ? 0 : Infinity),
  },
}
export type PlatformId = keyof typeof PLATFORMS

/** Metadata this resolver cannot interpret, so no count can be trusted. */
export class UnsupportedMetadataError extends Error {}

export function assertSpecifier(specifier: string) {
  if (!validRange(specifier)) throw new UnsupportedMetadataError(`Invalid range: ${specifier}`)
}

function padRelease(version: string, length: number): string {
  return version.replace(/^((?:\d+!)?)(\d+(?:\.\d+)*)/, (_, epoch: string, release: string) => {
    const parts = release.split('.')
    while (parts.length < length) parts.push('0')
    return epoch + parts.join('.')
  })
}

export function matchesSpecifier(version: string, specifier: string): boolean {
  assertSpecifier(specifier)
  return specifier.split(',').every(range => {
    const matchesPrefix = range.includes('*') || range.includes('~=')
    const candidate = matchesPrefix ? padRelease(version, range.split('.').length) : version
    return satisfies(candidate, range, { prereleases: true })
  })
}

/** Checks only the lower bound (https://docs.astral.sh/uv/pip/compatibility/#requires-python-upper-bounds). */
export function supportsPython(python: PythonVersion, requiresPython?: string | null): boolean {
  if (!requiresPython) return true
  if (!validRange(requiresPython)) return false
  const target = Number(python.split('.')[1])
  const isAllowed = (version: string) => matchesSpecifier(version, requiresPython)
  if (isAllowed(`3.${target}.0`)) return true
  return ['2.7', ...Array.from({ length: target }, (_, minor) => `3.${minor}`)].some(release =>
    Array.from({ length: MAX_PYTHON_PATCH + 1 }, (_, patch) => `${release}.${patch}`).some(
      isAllowed,
    ),
  )
}

export interface Wheel {
  version: string
  /** Lower ranks are preferred when a release has several compatible wheels. */
  rank: number
  build: string
}

const NATIVE_TAG_WEIGHT = 1000
const ANY_PLATFORM_RANK = 1_000_000

/** Orders tags as https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/ suggests. */
function rankPythonTag(tag: string, abi: string, targetMinor: number): number {
  const [, implementation, digits] = tag.match(/^(cp|py)3(\d*)$/) ?? []
  const age = digits ? targetMinor - Number(digits) : 0
  if (!implementation || age < 0) return Infinity
  if (implementation === 'py') {
    if (abi !== 'none') return Infinity
    return digits ? 100 + age * 2 : 101
  }
  if (!digits) return Infinity
  if (abi === 'abi3') return age ? 2 + age : 1
  if (age) return Infinity
  if (abi === tag) return 0
  return abi === 'none' ? 2 : Infinity
}

/** Compares build tags (https://packaging.python.org/en/latest/specifications/binary-distribution-format/#file-name-convention). */
export function compareBuilds(left: string, right: string): number {
  const [leftNumber, rightNumber] = [left, right].map(build => Number.parseInt(build || '-1', 10))
  return leftNumber! - rightNumber! || Number(left > right) - Number(left < right)
}

export function parseCompatibleWheel(
  filename: string,
  { python, platform }: Pick<ResolutionEnvironment, 'python' | 'platform'>,
): Wheel | null {
  const [, version, build = '', pythonTags, abiTags, platformTags] =
    filename.match(/^[^-]+-([^-]+)(?:-(\d[^-]*))?-([^-]+)-([^-]+)-([^-]+)\.whl$/) ?? []
  if (!version || !pythonTags || !abiTags || !platformTags) return null

  const targetMinor = Number(python.split('.')[1])
  const platforms = platformTags.split('.')
  const nativeRank = Math.min(...platforms.map(PLATFORMS[platform].rankTag))
  const ranks = pythonTags.split('.').flatMap(tag =>
    abiTags.split('.').flatMap(abi => {
      const rank = rankPythonTag(tag, abi, targetMinor) * NATIVE_TAG_WEIGHT
      const supportsAny = abi === 'none' && platforms.includes('any')
      return [rank + nativeRank, supportsAny ? rank + ANY_PLATFORM_RANK : Infinity]
    }),
  )
  const rank = Math.min(...ranks)
  return Number.isFinite(rank) ? { version, rank, build } : null
}

const MARKER_TOKENS = /\s*("[^"]*"|'[^']*'|not\s+in\b|\w+|[!<>=~]+|[()])\s*/y
const VERSION_MARKERS = new Set(['python_version', 'python_full_version', 'implementation_version'])
const FLIPPED_OPERATORS: Record<string, string> = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }

function tokenizeMarker(marker: string): string[] {
  const tokens: string[] = []
  MARKER_TOKENS.lastIndex = 0
  while (MARKER_TOKENS.lastIndex < marker.length) {
    const token = MARKER_TOKENS.exec(marker)?.[1]
    if (!token) throw new UnsupportedMetadataError(`Cannot parse marker: ${marker}`)
    tokens.push(token)
  }
  return tokens
}

function compareVersions(version: string, operator: string, operand: string): boolean {
  if (operator.endsWith('in')) {
    const isListed = operand
      .split(/[\s,|]+/)
      .some(item => item && matchesSpecifier(version, `==${item}`))
    return isListed === (operator === 'in')
  }
  return matchesSpecifier(version, operator + operand.trim())
}

function compareStrings(left: string, operator: string, right: string): boolean {
  if (operator === '==' || operator === '===') return left === right
  if (operator === '!=') return left !== right
  if (operator === 'in') return right.includes(left)
  if (operator.startsWith('not')) return !right.includes(left)
  throw new UnsupportedMetadataError(`Cannot compare strings with ${operator}`)
}

/** Evaluates a dependency marker (https://peps.python.org/pep-0508/#environment-markers). */
export function matchesMarker(
  marker: string,
  { python, platform }: Pick<ResolutionEnvironment, 'python' | 'platform'>,
  extra = '',
): boolean {
  const variables: Record<string, string> = {
    ...PLATFORMS[platform].markers,
    python_version: python,
    python_full_version: `${python}.0`,
    implementation_version: `${python}.0`,
    implementation_name: 'cpython',
    platform_python_implementation: 'CPython',
    platform_release: '',
    platform_version: '',
    extra,
  }
  const tokens = tokenizeMarker(marker)
  let position = 0

  function readOperand() {
    const token = tokens[position++] ?? ''
    if (/^["']/.test(token)) return { value: token.slice(1, -1) }
    const name = token.replace(/^python_implementation$/, 'platform_python_implementation')
    const value = variables[name]
    if (value === undefined)
      throw new UnsupportedMetadataError(`Unknown marker variable in: ${marker}`)
    return { name, value }
  }

  function readComparison(): boolean {
    if (tokens[position] === '(') {
      position++
      const result = readAlternatives()
      if (tokens[position++] !== ')')
        throw new UnsupportedMetadataError(`Unbalanced marker: ${marker}`)
      return result
    }
    const left = readOperand()
    const operator = tokens[position++] ?? ''
    const right = readOperand()
    if (left.name && VERSION_MARKERS.has(left.name))
      return compareVersions(left.value, operator, right.value)
    if (right.name && VERSION_MARKERS.has(right.name) && !operator.endsWith('in'))
      return compareVersions(right.value, FLIPPED_OPERATORS[operator] ?? operator, left.value)
    if (left.name === 'extra' || right.name === 'extra')
      return compareStrings(normalizePypiName(left.value), operator, normalizePypiName(right.value))
    return compareStrings(left.value, operator, right.value)
  }

  function readConjunction(): boolean {
    let result = readComparison()
    while (tokens[position] === 'and') {
      position++
      const next = readComparison()
      result &&= next
    }
    return result
  }

  function readAlternatives(): boolean {
    let result = readConjunction()
    while (tokens[position] === 'or') {
      position++
      const next = readConjunction()
      result ||= next
    }
    return result
  }

  const result = readAlternatives()
  if (position !== tokens.length)
    throw new UnsupportedMetadataError(`Unexpected marker syntax: ${marker}`)
  return result
}
