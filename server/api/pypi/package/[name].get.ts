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
    return transformPypiProject(
      project,
      requestedVersion,
      query.history === 'all' ? 'all' : 'recent',
      release,
    )
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: ERROR_NPM_FETCH_FAILED,
    })
  }
})
