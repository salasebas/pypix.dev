import { createError } from 'h3'
import * as v from 'valibot'
import type { PypiStats, PypiStatsSeries } from '#shared/types/pypi-stats'
import { CACHE_MAX_AGE_ONE_DAY, PYPISTATS_API } from '#shared/utils/constants'
import { normalizePypiName } from '#shared/utils/pypi'

type CachedStats = PypiStats | { refreshedAt: number; data: null }

const FRESH_MS = CACHE_MAX_AGE_ONE_DAY * 1000
const STALE_TTL = CACHE_MAX_AGE_ONE_DAY * 7
const RETRY_DELAY_MS = 60_000
const CACHE_PREFIX = 'pypi-stats:v1:'
const PROVIDER_RETRY_KEY = `${CACHE_PREFIX}retry`

const SeriesSchema = v.picklist([
  'recent',
  'overall',
  'python_major',
  'python_minor',
  'system',
] satisfies PypiStatsSeries[])
const DownloadsSchema = v.pipe(v.number(), v.integer(), v.minValue(0))
const RecentSchema = v.object({
  last_day: DownloadsSchema,
  last_week: DownloadsSchema,
  last_month: DownloadsSchema,
})
const DailySchema = v.array(
  v.object({
    date: v.pipe(v.string(), v.isoDate()),
    category: v.string(),
    downloads: DownloadsSchema,
  }),
)

const pending = new Map<string, Promise<PypiStats>>()

export async function fetchPypiStats(name: string, series: string): Promise<PypiStats> {
  const project = normalizePypiName(name)
  if (!/^[a-z0-9-]+$/.test(project) || !v.is(SeriesSchema, series))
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
  const cached = await readCache<CachedStats>(key)
  const isFresh = cached && Date.now() - cached.refreshedAt < FRESH_MS
  const current = isFresh ? cached : await refreshStats(key, project, series)
  if (current?.data) return current
  if (current) throw createError({ statusCode: 404, message: 'PyPI download stats not found' })
  if (cached?.data) return { ...cached, stale: true }
  throw createError({ statusCode: 503, message: 'PyPI download stats unavailable' })
}

async function refreshStats(
  key: string,
  project: string,
  series: PypiStatsSeries,
): Promise<CachedStats | undefined> {
  const retryKey = `${key}:retry`
  if ((await isPaused(PROVIDER_RETRY_KEY)) || (await isPaused(retryKey))) return

  try {
    const response = await fetch(`${PYPISTATS_API}/packages/${project}/${series}`, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'pypix.dev package page' },
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 429 || response.status === 503) {
      await pause(PROVIDER_RETRY_KEY, getRetryDelay(response))
      return
    }
    if (!response.ok && response.status !== 404)
      throw new Error(`PyPI Stats responded with ${response.status}`)
    const stats: CachedStats =
      response.status === 404
        ? { refreshedAt: Date.now(), data: null }
        : {
            ...parseStats(project, series, await response.json()),
            refreshedAt: Date.now(),
            stale: false,
          }
    await writeCache(key, stats, stats.data ? STALE_TTL : CACHE_MAX_AGE_ONE_DAY)
    return stats
  } catch (error) {
    console.error(`[pypi-stats] Failed to refresh ${project}/${series}:`, error)
    await pause(retryKey, RETRY_DELAY_MS)
  }
}

function parseStats(project: string, series: PypiStatsSeries, payload: unknown) {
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

async function isPaused(key: string) {
  return ((await readCache<number>(key)) ?? 0) > Date.now()
}

async function pause(key: string, delay: number) {
  await writeCache(key, Date.now() + delay, Math.ceil(delay / 1000))
}

async function readCache<T>(key: string) {
  const shared = await getCacheAdapter('generic')
    .get<T>(key)
    .catch(() => undefined)
  return shared ?? (await new LocalCacheAdapter().get<T>(key))
}

async function writeCache<T>(key: string, value: T, ttl: number) {
  await getCacheAdapter('generic')
    .set(key, value, ttl)
    .catch(() => new LocalCacheAdapter().set(key, value, ttl))
}
