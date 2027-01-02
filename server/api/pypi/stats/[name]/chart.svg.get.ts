import {
  createError,
  defineEventHandler,
  getQuery,
  getRouterParam,
  isError,
  sendRedirect,
  setResponseHeaders,
} from 'h3'
import * as v from 'valibot'
import { fetchPypiStats, isPypiProjectName, secondsUntilStale } from '#server/utils/pypi-stats'
import { renderPypiStatsChart } from '#server/utils/pypi-stats-chart'
import { normalizePypiName } from '#shared/utils/pypi'
import { downloadTrends, statsPeriods } from '#shared/utils/pypi-stats'

const RETRY_SECONDS = 300

const QuerySchema = v.strictObject({
  days: v.optional(
    v.pipe(v.picklist(statsPeriods.map(String)), v.transform(Number), v.picklist(statsPeriods)),
    '30',
  ),
  theme: v.optional(v.picklist(['light', 'dark']), 'light'),
})

export default defineEventHandler(async event => {
  const project = normalizePypiName(getRouterParam(event, 'name', { decode: true }) ?? '')
  const query = v.safeParse(QuerySchema, getQuery(event))
  if (!isPypiProjectName(project) || !query.success)
    throw createError({ statusCode: 400, message: 'Invalid PyPI project or chart options' })
  const { days, theme } = query.output
  const canonical = `/api/pypi/stats/${project}/chart.svg?days=${days}&theme=${theme}`
  if (event.node.req.originalUrl !== canonical) return sendRedirect(event, canonical, 308)

  const { content, maxAge } = await loadChart(project, days)
  setResponseHeaders(event, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': `public, max-age=${maxAge}`,
  })
  return renderPypiStatsChart({ project, days, theme, content })
})

async function loadChart(project: string, days: (typeof statsPeriods)[number]) {
  try {
    const history = await fetchPypiStats(project, 'overall')
    if (history.series === 'recent') throw new TypeError('Expected a daily download series')
    const [trend] = downloadTrends({ history, days, now: history.refreshedAt })
    return {
      content: trend ?? 'No data for this period',
      maxAge: Math.max(RETRY_SECONDS, secondsUntilStale(history)),
    }
  } catch (error) {
    if (!isError(error) || (error.statusCode !== 404 && error.statusCode !== 503)) throw error
    return {
      content: error.statusCode === 404 ? 'No download data yet' : 'Download data unavailable',
      maxAge: RETRY_SECONDS,
    }
  }
}
