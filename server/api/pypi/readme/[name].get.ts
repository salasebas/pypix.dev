import type { H3Event } from 'h3'
import { hash } from 'ohash'
import { CACHE_MAX_AGE_ONE_DAY, ERROR_NPM_FETCH_FAILED } from '#shared/utils/constants'
import { resolvePypiReadmeSource } from '#server/utils/pypi-metadata'
import { escapeHtml } from '#server/utils/html'

const renderPypiReadme = defineCachedFunction(
  async (_event: H3Event, source: Awaited<ReturnType<typeof resolvePypiReadmeSource>>) =>
    renderReadmeHtml(source.markdown ?? '', undefined, source.repoInfo),
  {
    name: 'pypi-readme',
    maxAge: 7 * CACHE_MAX_AGE_ONE_DAY,
    swr: false,
    getKey: (event, source) => hash([source, useRuntimeConfig(event).imageProxySecret]),
  },
)

export default defineEventHandler(async event => {
  try {
    const source = await resolvePypiReadmeSource(event)
    const { contentType, markdown } = source
    const format = contentType?.split(';', 1)[0]?.trim().toLowerCase()
    if (!markdown || format !== 'text/markdown') {
      return {
        contentType,
        html: markdown ? `<pre>${escapeHtml(markdown)}</pre>` : '',
        mdExists: Boolean(markdown),
        playgroundLinks: [],
        toc: [],
      }
    }
    const rendered = await renderPypiReadme(event, source)
    return { ...rendered, contentType }
  } catch (error: unknown) {
    handleApiError(error, {
      statusCode: 502,
      message: ERROR_NPM_FETCH_FAILED,
    })
  }
})
