import { ERROR_NPM_FETCH_FAILED } from '#shared/utils/constants'
import { transformPypiProject } from '#server/utils/pypi-package'
import { fetchPypiProject } from '#server/utils/pypi-metadata'

export default defineEventHandler(async event => {
  try {
    const name = getRouterParam(event, 'name') ?? ''
    const query = getQuery(event)
    const requestedVersion = typeof query.version === 'string' ? query.version : null
    const [project, release] = await Promise.all([
      fetchPypiProject(name),
      requestedVersion && requestedVersion !== 'latest'
        ? fetchPypiProject(name, requestedVersion)
        : undefined,
    ])
    const pkg = transformPypiProject(
      project,
      requestedVersion,
      query.history === 'all' ? 'all' : 'recent',
      release,
    )
    if (query.view !== 'overview' || !pkg.pypi) return pkg
    const { pypi, ...overview } = pkg
    return {
      ...overview,
      releaseCounts: {
        direct: pypi.requirements?.filter(item => !item.optional).length,
        requirements: pypi.requirements?.length,
        advisories: pypi.advisories?.length,
      },
    }
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: ERROR_NPM_FETCH_FAILED,
    })
  }
})
