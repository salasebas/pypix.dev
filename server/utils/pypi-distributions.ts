import { PYPI_BASE } from '#shared/utils/constants'
import type { PypiIndexFile } from './pypi-index'
import type { PypiProjectFile } from './pypi-package'

function parsePlatform(tag: string) {
  if (tag === 'win32') return 'Windows x86'
  if (tag.startsWith('win_')) return `Windows ${tag.slice(4)}`
  if (tag.startsWith('macosx_')) return tag.replace(/^macosx_(\d+)_(\d+)_/, 'macOS $1.$2+ ')
  if (/^(?:manylinux|musllinux|linux)/.test(tag)) return `Linux ${tag}`
  return tag
}

export function describeDistribution(file: PypiProjectFile) {
  const wheel = file.filename?.match(/-([\w.]+)-([\w.]+)-([\w.]+)\.whl$/i)
  const platform = wheel?.[3]
  return {
    filename: file.filename,
    type: file.packagetype,
    python: wheel?.[1] ?? file.python_version,
    abi: wheel?.[2],
    platform: platform?.split('.').map(parsePlatform).join(', '),
    requiresPython: file.requires_python,
    uploaded: file.upload_time_iso_8601 ?? file.upload_time,
    size: file.size,
    yanked: file.yanked,
    reason: file.yanked_reason,
    hashes: file.digests,
    url: file.url?.startsWith('https://files.pythonhosted.org/') ? file.url : null,
  }
}

interface Publisher {
  kind: string
  repository?: string
  workflow?: string
  environment?: string
}

async function publishers(url?: string | null) {
  if (!url) return []
  if (!url.startsWith(`${PYPI_BASE}/integrity/`)) return null
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!response.ok) return null
  const data: { attestation_bundles: { publisher: Publisher; attestations: unknown[] }[] } =
    await response.json()
  return data.attestation_bundles
    .filter(bundle => bundle.attestations.length)
    .map(bundle => bundle.publisher)
}

async function readMetadata(url: string | null, advertised: PypiIndexFile['core-metadata']) {
  if (!advertised || !url) return { status: 'unavailable' } as const
  if (advertised === true || !advertised.sha256) return { status: 'no_hash' } as const
  const response = await fetch(`${url}.metadata`, {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) return { status: 'error' } as const
  const bytes = await response.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(
    '',
  )
  if (hex !== advertised.sha256) return { status: 'mismatch' } as const
  const headers = new TextDecoder()
    .decode(bytes)
    .split(/\r?\n\r?\n/, 1)[0]!
    .replace(/\r?\n[ \t]+/g, ' ')
  const requirements = Array.from(headers.matchAll(/^Requires-Dist:(.+)$/gim), match =>
    match[1]!.trim(),
  )
  const python = headers.match(/^Requires-Python:(.+)$/im)?.[1]?.trim()
  return { status: 'checked', requirements, python } as const
}

export async function inspectDistribution(file: PypiProjectFile, index: PypiIndexFile) {
  const { url } = describeDistribution(file)
  const [metadata, provenance] = await Promise.all([
    readMetadata(url, index['core-metadata']).catch(() => ({ status: 'error' }) as const),
    publishers(index.provenance).catch(() => null),
  ])
  return { metadata, provenance }
}
