import type { H3Event } from 'h3'
import { hash } from 'ohash'
import { CACHE_MAX_AGE_ONE_DAY, ERROR_NPM_FETCH_FAILED } from '#shared/utils/constants'
import { normalizePypiName } from '#shared/utils/pypi'
import { fetchPypiProject } from '#server/utils/pypi-metadata'
import { escapeHtml } from '#server/utils/docs/text'

const renderPypiReadme = defineCachedFunction(
  async (_event: H3Event, name: string, _version: string, markdown: string) =>
    renderReadmeHtml(markdown, name),
  {
    name: 'pypi-readme',
    maxAge: 7 * CACHE_MAX_AGE_ONE_DAY,
    swr: false,
    getKey: (_event: H3Event, name, version, markdown) =>
      hash([normalizePypiName(name), version, markdown, useRuntimeConfig(_event).imageProxySecret]),
  },
)

export default defineEventHandler(async event => {
  try {
    const { version } = getQuery(event)
    const name = getRouterParam(event, 'name') ?? ''
    const { info } = await fetchPypiProject(name, typeof version === 'string' ? version : null)
    const contentType = info.description_content_type ?? null
    const format = contentType?.split(';', 1)[0]?.trim().toLowerCase()
    if (!info.description || format !== 'text/markdown') {
      return {
        contentType,
        html: info.description ? `<pre>${escapeHtml(info.description)}</pre>` : '',
        mdExists: Boolean(info.description),
        playgroundLinks: [],
        toc: [],
      }
    }
    const rendered = await renderPypiReadme(event, info.name, info.version, info.description)
    return { ...rendered, contentType }
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: ERROR_NPM_FETCH_FAILED,
    })
  }
})
