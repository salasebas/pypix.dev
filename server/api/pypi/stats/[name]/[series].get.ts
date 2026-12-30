import { fetchPypiStats } from '#server/utils/pypi-stats'

export default defineEventHandler(event =>
  fetchPypiStats(getRouterParam(event, 'name') ?? '', getRouterParam(event, 'series') ?? ''),
)
