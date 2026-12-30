import { createError, getQuery, getRouterParam, type H3Event } from 'h3'
import { hash } from 'ohash'
import { CACHE_MAX_AGE_ONE_DAY, PYPI_JSON_API } from '#shared/utils/constants'
import { normalizePypiName } from '#shared/utils/pypi'
import { compactPypiProject, getPypiRepositoryInfo, type PypiProjectJson } from './pypi-package'

interface Metadata {
  project?: PypiProjectJson
  etag?: string
  checkedAt: number
  retryAt?: number
}

const pending = new Map<string, Promise<PypiProjectJson>>()

export async function resolvePypiReadmeSource(event: H3Event) {
  const { version } = getQuery(event)
  const name = getRouterParam(event, 'name') ?? ''
  const { info } = await fetchPypiProject(name, typeof version === 'string' ? version : null)
  return {
    packageName: info.name,
    version: info.version,
    contentType: info.description_content_type ?? null,
    markdown: info.description,
    repoInfo: getPypiRepositoryInfo(info),
  }
}

export async function fetchPypiProject(name: string, version?: string | null) {
  const project = normalizePypiName(name)
  const release = version && version !== 'latest' ? version : ''
  if (
    !/^[a-z0-9-]+$/.test(project) ||
    (release && !/^[\w.+!-]+$/.test(release)) ||
    release === '.' ||
    release === '..'
  )
    throw createError({ statusCode: 404, message: 'Invalid PyPI project or version' })

  const key = hash(['v2', project, release])
  const active = pending.get(key)
  if (active) return active
  const request = loadMetadata(key, project, release)
  pending.set(key, request)
  try {
    return await request
  } finally {
    pending.delete(key)
  }
}

async function loadMetadata(key: string, name: string, release: string) {
  const storage = useStorage<Metadata>('cache:pypi-metadata')
  const cached = await storage.getItem(key).catch(() => null)
  const lifetime = release ? 300 : CACHE_MAX_AGE_ONE_DAY
  if (cached?.retryAt && Date.now() < cached.retryAt)
    throw createError({ statusCode: 503, message: 'PyPI requested a retry delay' })
  if (cached?.project && Date.now() - cached.checkedAt < lifetime * 1000) return cached.project

  const path = release ? `${name}/${encodeURIComponent(release)}` : name
  const response = await fetch(`${PYPI_JSON_API}/${path}/json`, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'pypix.dev package page',
      ...(cached?.etag && { 'If-None-Match': cached.etag }),
    },
    signal: AbortSignal.timeout(15000),
  })
  const checkedAt = Date.now()
  const ttl = lifetime + CACHE_MAX_AGE_ONE_DAY
  if (response.status === 304 && cached?.project) {
    await storage.setItem(key, { ...cached, checkedAt }, { ttl }).catch(() => {})
    return cached.project
  }
  if (!response.ok) {
    if (response.status === 404 || response.status === 410) {
      await storage.removeItem(key).catch(() => {})
      throw createError({ statusCode: 404, message: 'PyPI project or release not found' })
    }
    const delay = response.headers.get('Retry-After')
    if (delay || response.status === 429) {
      const retryAt =
        delay && !/^\d+$/.test(delay) ? Date.parse(delay) : checkedAt + Number(delay ?? 60) * 1000
      if (retryAt > checkedAt)
        await storage
          .setItem(
            key,
            { checkedAt: 0, ...cached, retryAt },
            { ttl: Math.max(ttl, Math.ceil((retryAt - checkedAt) / 1000)) },
          )
          .catch(() => {})
    }
    throw createError({ statusCode: 503, message: 'PyPI unavailable' })
  }

  const project: PypiProjectJson = await response.json()
  if (
    !project.info?.version ||
    !project.info.name ||
    !Array.isArray(project.urls) ||
    (!release && !project.releases)
  )
    throw createError({ statusCode: 502, message: 'Incomplete PyPI response' })
  if (!release) compactPypiProject(project)
  const etag = response.headers.get('etag') ?? undefined
  await storage.setItem(key, { project, etag, checkedAt }, { ttl }).catch(() => {})
  return project
}
