import { getPypiTimelinePage } from '#server/utils/pypi-timeline'

export default defineCachedEventHandler(
  async event => {
    const packageName = getRouterParam(event, 'name')
    if (!packageName) {
      throw createError({ statusCode: 404, message: 'Package name is required' })
    }

    try {
      const project = await fetchPypiProject(event, packageName)
      return buildPypiTimeline(project, getPypiTimelinePage(packageName, getQuery(event)))
    } catch (error: unknown) {
      handleApiError(error, {
        statusCode: 502,
        message: `Failed to fetch PyPI timeline for ${packageName}`,
      })
    }
  },
  {
    maxAge: CACHE_MAX_AGE_ONE_DAY,
    swr: false,
    getKey: event => getPypiTimelinePage(getRouterParam(event, 'name') ?? '', getQuery(event)).key,
  },
)
