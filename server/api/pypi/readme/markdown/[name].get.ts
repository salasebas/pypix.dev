import type { H3Event } from 'h3'
import { ERROR_NPM_FETCH_FAILED } from '#shared/utils/constants'
import { resolvePypiReadmeSource } from '#server/utils/pypi-metadata'

export default async function getPypiMarkdownReadme(event: H3Event) {
  try {
    return await resolvePypiReadmeSource(event)
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: ERROR_NPM_FETCH_FAILED,
    })
  }
}
