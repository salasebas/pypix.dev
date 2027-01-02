import { normalizePypiName } from './pypi'

const PEP_440 =
  /^v?(?:(\d+)!)?(\d+(?:\.\d+)*)(?:[-_.]?(alpha|a|beta|[bc]|preview|pre|rc)[-_.]?(\d*))?(?:-(\d+)|[-_.]?(post|rev|r)[-_.]?(\d*))?(?:[-_.]?(dev)[-_.]?(\d*))?(?:\+([a-z0-9]+(?:[-_.][a-z0-9]+)*))?$/i
const PRERELEASES: Record<string, string> = {
  alpha: 'a',
  beta: 'b',
  c: 'rc',
  pre: 'rc',
  preview: 'rc',
}
const GENERIC_NAMES = new Set(['', 'release', 'rel', 'version', 'ver'])

/** Returns one spelling for versions that PEP 440 considers equal. */
export function canonicalizePypiVersion(version: string): string | null {
  const match = PEP_440.exec(version.trim())
  if (!match) return null
  const [, epoch, release = '', pre, preNumber, implicitPost, post, postNumber, dev, devNumber] =
    match
  const local = match[10]
  const label = pre?.toLowerCase()
  return [
    `${Number(epoch ?? 0)}!`,
    release
      .split('.')
      .map(Number)
      .join('.')
      .replace(/(?:\.0)+$/, ''),
    label ? `${PRERELEASES[label] ?? label}${Number(preNumber)}` : '',
    implicitPost || post ? `.post${Number(implicitPost ?? postNumber)}` : '',
    dev ? `.dev${Number(devNumber)}` : '',
    local ? `+${local.toLowerCase().replace(/[-_]/g, '.')}` : '',
  ].join('')
}

interface ReleaseTarget {
  packageName: string
  repositoryName: string
  version: string
}

function parseTag(tag: string, packageName: string) {
  const named = canonicalizePypiVersion(tag) ? null : /^(.+?)(==|[-_@/])(v?\d.*)$/i.exec(tag)
  const [, name = '', separator = '', rest = tag] = named ?? []
  const version = rest.replace(/^v/i, '')
  const canonical = canonicalizePypiVersion(version)
  if (!canonical) return null
  const generic = GENERIC_NAMES.has(name.toLowerCase())
  const own = !generic && normalizePypiName(name) === normalizePypiName(packageName)
  return {
    tag,
    version,
    canonical,
    generic,
    namesPackage: own || (!generic && version.includes('.')),
    own,
    prefix: `${generic || own ? name : packageName}${separator}${rest.slice(0, rest.length - version.length)}`,
  }
}

/**
 * Finds the release tag for a PyPI version. `lookups` lists exact tags to request when the match
 * may be older than the listed releases.
 */
export function matchReleaseTag(
  tags: string[],
  { packageName, repositoryName, version }: ReleaseTarget,
): { tag: string | null; lookups: string[] } {
  const parsed = tags.flatMap(tag => parseTag(tag, packageName) ?? [])
  const acceptsGeneric =
    normalizePypiName(repositoryName) === normalizePypiName(packageName) ||
    !parsed.some(tag => tag.namesPackage)
  const canonical = canonicalizePypiVersion(version)
  const matches = parsed.filter(tag => canonical !== null && tag.canonical === canonical)
  const candidates = [
    ...matches.filter(tag => tag.own),
    ...(acceptsGeneric ? matches.filter(tag => tag.generic) : []),
  ]
  const match = candidates.find(tag => tag.version === version) ?? candidates[0]
  if (match) return { tag: match.tag, lookups: [] }

  const prefixes = new Set(
    parsed.filter(tag => (tag.generic ? acceptsGeneric : tag.namesPackage)).map(tag => tag.prefix),
  )
  if (acceptsGeneric) prefixes.add('v').add('')
  return { tag: null, lookups: [...prefixes].slice(0, 4).map(prefix => prefix + version) }
}
