import { hash } from 'ohash'
import { parseQuery } from 'ufo'
import type { H3Event } from 'h3'
import {
  type PypiArchiveEntry,
  ArchiveError,
  buildPypiFileTree,
  downloadPypiArchive,
  isPypiDistributionKind,
  pickPypiInspectableFile,
  readPypiFile,
} from '#shared/pypi/archive'
import { normalizePypiName } from '#shared/utils/pypi'
import type { ReadmeResponse } from '#shared/types/readme'
import { getPypiRepositoryInfo } from './pypi-package'

const limits = { archive: 2 * 1024 * 1024, tar: 8 * 1024 * 1024, entries: 2_000 }

export async function resolvePypiArchive(event: H3Event, url = getRequestURL(event)) {
  const name = normalizePypiName(getRouterParam(event, 'name') ?? '')
  const version = getRouterParam(event, 'version', { decode: true })
  if (!name || !version)
    throw createError({ statusCode: 404, message: 'Package name and version are required' })
  const signal = getRequestAbortSignal(event)
  const project = await fetchPypiProject(name, version)
  const preference = parseQuery(url.search).filePreference
  const files = project.urls
  const file = pickPypiInspectableFile(
    Array.isArray(files) ? files : undefined,
    isPypiDistributionKind(preference) ? preference : 'all',
  )
  if (!file?.url || !file.filename || !file.digests?.sha256) {
    throw createError({ statusCode: 404, message: 'No inspectable PyPI distribution found' })
  }
  return {
    name,
    version,
    signal,
    repoInfo: getPypiRepositoryInfo(project.info),
    file: { url: file.url, filename: file.filename, size: file.size },
    digest: file.digests.sha256,
  }
}

type ArchiveRequest = Awaited<ReturnType<typeof resolvePypiArchive>>

let lastArchive: { key: string; entries: PypiArchiveEntry[] } | undefined

async function getArchiveEntries({ digest, file, signal }: ArchiveRequest) {
  signal.throwIfAborted()
  const key = JSON.stringify([digest, file.url, file.filename, file.size])
  if (lastArchive?.key === key) return lastArchive.entries

  const entries = await downloadPypiArchive(file, limits, signal)
  lastArchive = { key, entries }
  return entries
}

export const getPypiPackageFileTree = defineCachedFunction(
  async (_event: H3Event, request: ArchiveRequest): Promise<PackageFileTreeResponse> => {
    const { name, version } = request
    const entries = await getArchiveEntries(request)
    return { package: name, version, tree: buildPypiFileTree(entries) }
  },
  {
    maxAge: CACHE_MAX_AGE_ONE_YEAR,
    name: 'pypi-files',
    swr: false,
    getKey: (_event: H3Event, { name, version, digest }: ArchiveRequest) =>
      hash([name, version, digest]),
  },
)

export const getPypiPackageFileContent = defineCachedFunction(
  async (
    _event: H3Event,
    request: ArchiveRequest,
    path: string,
  ): Promise<PackageFileContentResponse> => {
    const { name, version } = request
    const entries = await getArchiveEntries(request)
    const data = await readPypiFile(entries, path)
    const binary = data.subarray(0, 1024).includes(0)
    const language = getLanguageFromPath(path)
    const content = binary ? '' : new TextDecoder().decode(data)
    const html = binary ? '' : await highlightCode(content, language)
    let markdownHtml: ReadmeResponse | undefined
    if (!binary && language === 'markdown') {
      const { repoInfo } = request
      const directory = [repoInfo?.directory, ...path.split('/').slice(0, -1)]
        .filter(Boolean)
        .join('/')
      markdownHtml = await renderReadmeHtml(
        content,
        undefined,
        repoInfo && { ...repoInfo, directory },
      ).catch(() => undefined)
    }
    return {
      package: name,
      version,
      path,
      language,
      content,
      html,
      markdownHtml,
      contentType: binary ? 'application/octet-stream' : 'text/plain; charset=utf-8',
      lines: content.split('\n').length,
    }
  },
  {
    maxAge: CACHE_MAX_AGE_ONE_YEAR,
    name: 'pypi-file',
    swr: false,
    getKey: (_event: H3Event, { name, version, digest, repoInfo }: ArchiveRequest, path: string) =>
      hash([name, version, digest, path, repoInfo, useRuntimeConfig(_event).imageProxySecret]),
  },
)

export function handlePypiArchiveError(error: unknown): never {
  if (error instanceof ArchiveError)
    throw createError({ statusCode: error.statusCode, message: error.message })
  handleApiError(error, { statusCode: 502, message: 'Failed to inspect PyPI distribution' })
}
