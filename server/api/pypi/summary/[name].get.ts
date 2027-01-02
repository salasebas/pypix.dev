import { fetchPypiProject } from '#server/utils/pypi-metadata'

export default defineEventHandler(async event => {
  try {
    const { info } = await fetchPypiProject(getRouterParam(event, 'name') ?? '')
    return { version: info.version, description: info.summary ?? '' }
  } catch (error: unknown) {
    handleApiError(error, { statusCode: 502, message: 'PyPI project summary unavailable' })
  }
})
