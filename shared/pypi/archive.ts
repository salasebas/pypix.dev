import type { PackageFileTree } from '../types/npm-registry'

const ZIP_EOCD_SIGNATURE = 0x06054b50
const ZIP_CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50
const ZIP_LOCAL_FILE_SIGNATURE = 0x04034b50
const TAR_BLOCK_SIZE = 512
export const MAX_FILE_SIZE = 500 * 1024
const decoder = new TextDecoder()

export class ArchiveError extends Error {
  readonly statusCode: number
  constructor(statusCode: number, message: string) {
    super(message)
    this.statusCode = statusCode
  }
}

export interface ArchiveLimits {
  archive: number
  tar: number
  entries: number
}

export interface PypiArchiveEntry {
  path: string
  size: number
  crc32: () => number
  read: () => Promise<Uint8Array>
}

const PACKAGE_TYPES = { sdist: 'sdist', wheels: 'bdist_wheel', dumb: 'bdist_dumb' }

export type PypiDistributionKind = keyof typeof PACKAGE_TYPES
export type PypiFilePreference = 'all' | PypiDistributionKind

export function isPypiDistributionKind(value: unknown): value is PypiDistributionKind {
  return typeof value === 'string' && Object.hasOwn(PACKAGE_TYPES, value)
}

interface Distribution {
  filename?: string
  packagetype?: string
  url?: string
  size?: number
  yanked?: boolean
}

function listInspectableFiles<T extends Distribution>(files: T[] | undefined): T[] {
  return (files ?? []).filter(
    file => !file.yanked && file.url && /\.(?:tar\.gz|tgz|whl|zip)$/.test(file.filename ?? ''),
  )
}

function orderDistributionKinds(preference: PypiFilePreference): PypiDistributionKind[] {
  const kinds: PypiDistributionKind[] = ['sdist', 'wheels', 'dumb']
  return preference === 'all' ? kinds : [preference, ...kinds.filter(kind => kind !== preference)]
}

export function pickPypiInspectableFile<T extends Distribution>(
  files: T[] | undefined,
  preference: PypiFilePreference = 'all',
): T | undefined {
  const candidates = listInspectableFiles(files)
  for (const kind of orderDistributionKinds(preference)) {
    const file = candidates.find(candidate => candidate.packagetype === PACKAGE_TYPES[kind])
    if (file) return file
  }
  return candidates[0]
}

async function readLimited(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        throw new ArchiveError(413, 'Archive data exceeds the browsing limit')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const data = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.byteLength
  }
  return data
}

function decompress(data: Uint8Array<ArrayBuffer>, format: 'gzip' | 'deflate-raw', limit: number) {
  let position = 0
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (position >= data.length) return controller.close()
      const chunk = data.subarray(position, position + 4096)
      position += chunk.length
      controller.enqueue(chunk)
    },
  }).pipeThrough(new DecompressionStream(format))
  return readLimited(stream, limit)
}

function tarString(buffer: Uint8Array, start: number, length: number) {
  const field = buffer.subarray(start, start + length)
  const end = field.indexOf(0)
  return decoder.decode(end === -1 ? field : field.subarray(0, end)).trim()
}

const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value
})

function crc32(data: Uint8Array) {
  let value = 0xffffffff
  for (const byte of data) value = CRC32_TABLE[(value ^ byte) & 0xff]! ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function readPaxPath(records: Uint8Array) {
  let path: string | undefined
  let offset = 0
  while (offset < records.length) {
    const space = records.indexOf(0x20, offset)
    const length = Number(decoder.decode(records.subarray(offset, Math.max(offset, space))))
    const end = offset + length
    if (!Number.isSafeInteger(length) || end <= Math.max(offset, space) || end > records.length) {
      throw new ArchiveError(422, 'Invalid tar extended header')
    }
    const record = decoder.decode(records.subarray(space + 1, end - 1))
    if (record.startsWith('path=')) path = record.slice('path='.length)
    offset = end
  }
  return path
}

function checkEntry(count: number, nameLength: number, limits: ArchiveLimits) {
  if (count > limits.entries || nameLength > 1024) {
    throw new ArchiveError(413, 'Archive index exceeds the browsing limit')
  }
}

function extractTarEntries(buffer: Uint8Array, limits: ArchiveLimits) {
  const entries: PypiArchiveEntry[] = []
  let offset = 0
  let longName: string | undefined

  while (offset + TAR_BLOCK_SIZE <= buffer.length) {
    const name = tarString(buffer, offset, 100)
    if (!name && buffer.subarray(offset, offset + TAR_BLOCK_SIZE).every(byte => byte === 0)) break
    const prefix = tarString(buffer, offset + 345, 155)
    const fullName = longName ?? (prefix ? `${prefix}/${name}` : name)
    const size = Number.parseInt(tarString(buffer, offset + 124, 12), 8)
    const type = String.fromCharCode(buffer[offset + 156]!)
    const start = offset + TAR_BLOCK_SIZE
    if (!Number.isSafeInteger(size) || size < 0 || start + size > buffer.length) {
      throw new ArchiveError(422, 'Invalid tar entry size')
    }
    longName = undefined
    if (type === 'L') {
      checkEntry(entries.length, size, limits)
      longName = tarString(buffer, start, size)
    } else if (type === 'x') {
      longName = readPaxPath(buffer.subarray(start, start + size))
    } else if ((type === '0' || type === '\0') && fullName) {
      checkEntry(entries.length + 1, fullName.length, limits)
      const data = buffer.subarray(start, start + size)
      entries.push({
        path: fullName.replace(/^\.\//, ''),
        size,
        crc32: () => crc32(data),
        read: async () => data,
      })
    }
    offset = start + Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE
  }
  return entries
}

function extractZipEntries(buffer: Uint8Array<ArrayBuffer>, limits: ArchiveLimits) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length)
  const u32 = (start: number) => view.getUint32(start, true)
  const u16 = (start: number) => view.getUint16(start, true)
  let end = buffer.length - 22
  const min = Math.max(0, buffer.length - 65_557)
  while (end >= min && u32(end) !== ZIP_EOCD_SIGNATURE) end--
  if (end < min) throw new ArchiveError(422, 'Invalid zip archive')
  const count = u16(end + 10)
  let offset = u32(end + 16)
  const entries: PypiArchiveEntry[] = []
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || u32(offset) !== ZIP_CENTRAL_DIRECTORY_SIGNATURE) {
      throw new ArchiveError(422, 'Invalid zip central directory')
    }
    const method = u16(offset + 10)
    const checksum = u32(offset + 16)
    const compressedSize = u32(offset + 20)
    const size = u32(offset + 24)
    const nameLength = u16(offset + 28)
    const local = u32(offset + 42)
    const name = decoder.decode(buffer.subarray(offset + 46, offset + 46 + nameLength))
    offset += 46 + nameLength + u16(offset + 30) + u16(offset + 32)
    if (!name || name.endsWith('/')) continue
    checkEntry(entries.length + 1, nameLength, limits)
    entries.push({
      path: name.replace(/^\.\//, ''),
      size,
      crc32: () => checksum,
      async read() {
        if (local + 30 > end || u32(local) !== ZIP_LOCAL_FILE_SIGNATURE) {
          throw new ArchiveError(422, 'Invalid zip local file header')
        }
        const start = local + 30 + u16(local + 26) + u16(local + 28)
        if (start + compressedSize > end) throw new ArchiveError(422, 'Invalid zip entry size')
        const data = buffer.subarray(start, start + compressedSize)
        if (method === 0) return data
        if (method === 8) return decompress(data, 'deflate-raw', MAX_FILE_SIZE)
        throw new ArchiveError(415, 'Unsupported zip compression method')
      },
    })
  }
  return entries
}

export async function extractPypiArchiveEntries(
  response: Response,
  filename: string,
  limits: ArchiveLimits,
): Promise<PypiArchiveEntry[]> {
  if (!response.ok || !response.body) throw new ArchiveError(502, 'Failed to fetch distribution')
  if (Number(response.headers.get('Content-Length')) > limits.archive) {
    await response.body.cancel()
    throw new ArchiveError(413, 'Archive exceeds the browsing limit')
  }
  const data = await readLimited(response.body, limits.archive)
  if (filename.endsWith('.tar.gz') || filename.endsWith('.tgz')) {
    return extractTarEntries(await decompress(data, 'gzip', limits.tar), limits)
  }
  if (filename.endsWith('.whl') || filename.endsWith('.zip')) return extractZipEntries(data, limits)
  throw new ArchiveError(415, 'Unsupported PyPI archive type')
}

export async function readPypiEntry(entry: PypiArchiveEntry) {
  if (entry.size > MAX_FILE_SIZE)
    throw new ArchiveError(413, 'File exceeds the 500 KiB browsing limit')
  const data = await entry.read()
  if (data.length !== entry.size) throw new ArchiveError(422, 'Incorrect file size')
  return data
}

export async function readPypiFile(entries: PypiArchiveEntry[], path: string) {
  const entry = stripArchiveRoot(entries).findLast(item => item.path === path)
  if (!entry) throw new ArchiveError(404, 'File not found')
  return readPypiEntry(entry)
}

function getArchiveRoot(paths: string[]): string | null {
  const root = paths[0]?.split('/', 1)[0]
  return root && paths.every(path => path.startsWith(`${root}/`)) ? root : null
}

export function stripArchiveRoot<T extends { path: string }>(entries: T[]): T[] {
  const root = getArchiveRoot(entries.map(entry => entry.path))
  if (!root) return entries

  return entries
    .map(entry => ({ ...entry, path: entry.path.slice(root.length + 1) }))
    .filter(entry => entry.path)
}

function sortFileTree(nodes: PackageFileTree[]) {
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  for (const node of nodes) {
    if (node.children) sortFileTree(node.children)
  }
}

export function buildPypiFileTree(
  entries: Array<Pick<PypiArchiveEntry, 'path' | 'size'>>,
): PackageFileTree[] {
  const normalizedEntries = stripArchiveRoot(entries)
  const root: PackageFileTree[] = []
  const byPath = new Map<string, PackageFileTree>()

  for (const entry of normalizedEntries) {
    const parts = entry.path.split('/').filter(Boolean)
    if (parts.length > 32 || parts.some(part => part === '.' || part === '..'))
      throw new ArchiveError(422, 'Invalid archive path')
    let current = root
    let currentPath = ''

    for (let index = 0; index < parts.length; index++) {
      const name = parts[index]!
      const isFile = index === parts.length - 1
      currentPath = currentPath ? `${currentPath}/${name}` : name
      let node = byPath.get(currentPath)

      if (!node) {
        node = {
          name,
          path: currentPath,
          type: isFile ? 'file' : 'directory',
          size: isFile ? entry.size : 0,
          ...(isFile ? {} : { children: [] }),
        }
        if (byPath.size >= 20_000) throw new ArchiveError(413, 'Too many file tree nodes')
        byPath.set(currentPath, node)
        current.push(node)
      }

      if (isFile) {
        node.size = entry.size
      } else {
        node.size = (node.size ?? 0) + entry.size
        current = node.children ?? (node.children = [])
      }
    }
  }

  sortFileTree(root)
  return root
}

export async function downloadPypiArchive(
  file: { url: string; filename: string; size?: number },
  limits: ArchiveLimits,
  signal?: AbortSignal,
) {
  if (new URL(file.url).origin !== 'https://files.pythonhosted.org')
    throw new ArchiveError(422, 'Invalid distribution URL')
  if (file.size && file.size > limits.archive)
    throw new ArchiveError(413, 'Archive exceeds the browsing limit')
  const response = await fetch(file.url, { signal, redirect: 'error', credentials: 'omit' })
  return extractPypiArchiveEntries(response, file.filename, limits)
}

/**
 * Opens the same kind of distribution for every release, so their files can be compared.
 * Falls back to the next kind when one is missing or exceeds the limits.
 */
export async function openPypiArchives(
  releases: Distribution[][],
  preference: PypiFilePreference,
  limits: ArchiveLimits,
): Promise<{ distribution: PypiDistributionKind; archives: PypiArchiveEntry[][] }> {
  let failure = new ArchiveError(404, 'No inspectable PyPI distribution found')
  for (const distribution of orderDistributionKinds(preference)) {
    const files = releases.flatMap(release => {
      const candidates = listInspectableFiles(release).filter(
        file => file.packagetype === PACKAGE_TYPES[distribution],
      )
      const { url, filename, size } =
        candidates.find(file => (file.size ?? 0) <= limits.archive) ?? candidates[0] ?? {}
      return url && filename ? [{ url, filename, size }] : []
    })
    if (files.length !== releases.length) continue
    const attempt = new AbortController()
    try {
      const archives = await Promise.all(
        files.map(file => downloadPypiArchive(file, limits, attempt.signal)),
      )
      return { distribution, archives }
    } catch (error) {
      attempt.abort()
      if (!(error instanceof ArchiveError) || error.statusCode !== 413) throw error
      failure = error
    }
  }
  throw failure
}
