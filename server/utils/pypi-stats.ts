import { createError } from 'h3'
import * as v from 'valibot'
import type { PypiStats, PypiStatsSeries } from '#shared/types/pypi-stats'
import { CACHE_MAX_AGE_ONE_DAY, PYPISTATS_API } from '#shared/utils/constants'
import { normalizePypiName } from '#shared/utils/pypi'
import { requestVersionDownloads } from '#server/utils/clickpy'

type CachedStats = PypiStats | { refreshedAt: number; data: null }

const FRESH_MS = CACHE_MAX_AGE_ONE_DAY * 1000
const STALE_TTL = CACHE_MAX_AGE_ONE_DAY * 7
const RETRY_DELAY_MS = 60_000
const CACHE_PREFIX = 'pypi-stats:v1:'
const PYPISTATS_RETRY_KEY = `${CACHE_PREFIX}retry`
const CLICKPY_RETRY_KEY = `${CACHE_PREFIX}clickpy:retry`

const SeriesSchema = v.picklist([
  'recent',
  'overall',
  'version',
  'python_major',
  'python_minor',
  'system',
] satisfies PypiStatsSeries[])
const DownloadsSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(0))
const RecentSchema = v.object({
  last_day: DownloadsSchema,
  last_week: DownloadsSchema,
  last_month: DownloadsSchema,
})
const DailySchema = v.array(
  v.object({
    date: v.pipe(
      v.string(),
      v.isoDate(),
      v.check(date => new Date(date).toISOString().startsWith(date)),
    ),
    category: v.pipe(v.string(), v.nonEmpty()),
    downloads: DownloadsSchema,
  }),
)
const ClickPySchema = v.object({ data: DailySchema, exception: v.optional(v.never()) })

const pending = new Map<string, Promise<PypiStats>>()

export function isPypiProjectName(project: string) {
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(project)
}

export function secondsUntilStale({ refreshedAt }: PypiStats) {
  const age = Math.ceil((Date.now() - refreshedAt) / 1000)
  return Math.max(0, CACHE_MAX_AGE_ONE_DAY - age)
}

export async function fetchPypiStats(name: string, series: string): Promise<PypiStats> {
  const project = normalizePypiName(name)
  if (!isPypiProjectName(project) || !v.is(SeriesSchema, series))
    throw createError({ statusCode: 404, message: 'Invalid PyPI project or download series' })

  const key = `${CACHE_PREFIX}${project}:${series}`
  const active = pending.get(key)
  if (active) return active
  const request = loadStats(key, project, series)
  pending.set(key, request)
  try {
    return await request
  } finally {
    pending.delete(key)
  }
}

async function loadStats(key: string, project: string, series: PypiStatsSeries) {
  const cache = getCacheAdapter('pypi-stats')
  const cached = await readCache<CachedStats>(cache, key)
  const isFresh = cached && Date.now() - cached.refreshedAt < FRESH_MS
  const current = isFresh ? cached : await refreshStats(cache, key, project, series, !!cached?.data)
  if (current?.data) return current
  if (current) throw createError({ statusCode: 404, message: 'PyPI download stats not found' })
  if (cached?.data) return { ...cached, stale: true }
  throw createError({ statusCode: 503, message: 'PyPI download stats unavailable' })
}

async function refreshStats(
  cache: CacheAdapter,
  key: string,
  project: string,
  series: PypiStatsSeries,
  hasSnapshot: boolean,
): Promise<CachedStats | undefined> {
  const retryKey = `${key}:retry`
  const providerRetryKey = series === 'version' ? CLICKPY_RETRY_KEY : PYPISTATS_RETRY_KEY
  if ((await isPaused(cache, providerRetryKey)) || (await isPaused(cache, retryKey))) return

  const claimed = await cache.setIfAbsent?.(key + ':refresh', '1', 15).catch(() => true)
  if (claimed === false) {
    if (hasSnapshot) return
    for (const delay of [200, 500, 1000, 2000]) {
      await new Promise(resolve => setTimeout(resolve, delay))
      const result = await readCache<CachedStats>(cache, key)
      if (result) return result
    }
    return
  }

  try {
    const init = {
      headers: { 'Accept': 'application/json', 'User-Agent': 'pypix.dev package page' },
      signal: AbortSignal.timeout(10_000),
    }
    const response =
      series === 'version'
        ? await requestVersionDownloads(project, init)
        : await fetch(`${PYPISTATS_API}/packages/${project}/${series}`, init)
    const isUnknownProject = response.status === 404 && series !== 'version'
    if (!response.ok && !isUnknownProject) {
      if (response.status === 429 || response.headers.has('Retry-After'))
        await pause(cache, providerRetryKey, getRetryDelay(response))
      await pause(cache, retryKey, RETRY_DELAY_MS)
      return
    }
    const stats: CachedStats = isUnknownProject
      ? { refreshedAt: Date.now(), data: null }
      : {
          ...parseStats(project, series, await response.json()),
          refreshedAt: Date.now(),
          stale: false,
        }
    await writeCache(cache, key, stats, stats.data ? STALE_TTL : CACHE_MAX_AGE_ONE_DAY)
    return stats
  } catch (error) {
    console.error(`[pypi-stats] Failed to refresh ${project}/${series}:`, error)
    await pause(cache, retryKey, RETRY_DELAY_MS)
  }
}

function parseStats(project: string, series: PypiStatsSeries, payload: unknown) {
  if (series === 'version') return { series, data: v.parse(ClickPySchema, payload).data }
  const envelope = {
    package: v.pipe(v.string(), v.transform(normalizePypiName), v.literal(project)),
    type: v.literal(`${series}_downloads`),
  }
  return series === 'recent'
    ? { series, data: v.parse(v.object({ ...envelope, data: RecentSchema }), payload).data }
    : { series, data: v.parse(v.object({ ...envelope, data: DailySchema }), payload).data }
}

function getRetryDelay(response: Response) {
  const value = response.headers.get('Retry-After') ?? ''
  const delay = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return delay > 0 ? delay : RETRY_DELAY_MS
}

async function isPaused(cache: CacheAdapter, key: string) {
  return ((await readCache<number>(cache, key)) ?? 0) > Date.now()
}

let localPause = Promise.resolve()

async function pause(cache: CacheAdapter, key: string, delay: number) {
  const deadline = Date.now() + delay
  if (key !== PYPISTATS_RETRY_KEY && key !== CLICKPY_RETRY_KEY)
    return writeCache(cache, key, deadline, Math.ceil(delay / 1000))

  if (cache.extendDeadline) {
    const saved = await cache.extendDeadline(key, deadline).then(
      () => true,
      () => false,
    )
    if (saved) return
  }
  const local = new LocalCacheAdapter()
  localPause = localPause
    .then(async () => {
      if (((await local.get<number>(key)) ?? 0) < deadline)
        await local.set(key, deadline, Math.ceil(delay / 1000))
    })
    .catch(() => {})
  await localPause
}

function timestamp(value: CachedStats | number) {
  return typeof value === 'number' ? value : value.refreshedAt
}

async function readCache<T extends CachedStats | number>(cache: CacheAdapter, key: string) {
  const shared = await cache.get<T>(key).catch(() => undefined)
  if (cache instanceof LocalCacheAdapter) return shared
  const local = await new LocalCacheAdapter().get<T>(key)
  if (shared === undefined || (local !== undefined && timestamp(local) > timestamp(shared)))
    return local
  return shared
}

async function writeCache<T>(cache: CacheAdapter, key: string, value: T, ttl: number) {
  await cache.set(key, value, ttl).catch(() => new LocalCacheAdapter().set(key, value, ttl))
}
