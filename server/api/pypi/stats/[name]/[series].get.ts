import { fetchPypiStats, secondsUntilStale } from '#server/utils/pypi-stats'

export default defineEventHandler(async event => {
  const stats = await fetchPypiStats(
    getRouterParam(event, 'name') ?? '',
    getRouterParam(event, 'series') ?? '',
  )
  setResponseHeader(
    event,
    'Cache-Control',
    stats.stale ? 'no-store' : `public, max-age=${secondsUntilStale(stats)}`,
  )
  return stats
})
