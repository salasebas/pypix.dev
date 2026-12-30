import { CACHE_MAX_AGE_ONE_DAY } from '#shared/utils/constants'
import { fetchPypiStats } from '#server/utils/pypi-stats'

export default defineEventHandler(async event => {
  const stats = await fetchPypiStats(
    getRouterParam(event, 'name') ?? '',
    getRouterParam(event, 'series') ?? '',
  )
  const age = Math.ceil((Date.now() - stats.refreshedAt) / 1000)
  setResponseHeader(
    event,
    'Cache-Control',
    stats.stale ? 'no-store' : `public, max-age=${Math.max(0, CACHE_MAX_AGE_ONE_DAY - age)}`,
  )
  return stats
})
