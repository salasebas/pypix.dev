import type { H3Event } from 'h3'
import { ERROR_NPM_FETCH_FAILED } from '#shared/utils/constants'
import { fetchPypiProject } from '#server/utils/pypi-metadata'

export default async function getPypiMarkdownReadme(event: H3Event) {
  try {
    const { version } = getQuery(event)
    const name = getRouterParam(event, 'name') ?? ''
    const project = await fetchPypiProject(name, typeof version === 'string' ? version : null)
    return {
      packageName: project.info.name,
      version: project.info.version,
      contentType: project.info.description_content_type ?? null,
      markdown: project.info.description,
      repoInfo: undefined,
    }
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: ERROR_NPM_FETCH_FAILED,
    })
  }
}
