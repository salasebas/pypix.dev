import { getPypiTimelinePage } from '#server/utils/pypi-timeline'

export default defineEventHandler(async event => {
  const packageName = getRouterParam(event, 'name')
  if (!packageName) {
    throw createError({ statusCode: 404, message: 'Package name is required' })
  }

  try {
    const project = await fetchPypiProject(packageName)
    return buildPypiTimeline(project, getPypiTimelinePage(packageName, getQuery(event)))
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: `Failed to fetch PyPI timeline for ${packageName}`,
    })
  }
})
