import type { ReadmeResponse } from '#shared/types/readme'

function isProbablyBinary(content: Buffer): boolean {
  const sample = content.subarray(0, Math.min(content.length, 1024))
  return sample.includes(0)
}

export default defineCachedEventHandler(
  async event => {
    const packageName = getRouterParam(event, 'name')
    const version = getRouterParam(event, 'version')
    const filePath = getRouterParam(event, 'filePath')

    if (!packageName || !version || !filePath) {
      throw createError({ statusCode: 404, message: ERROR_PACKAGE_VERSION_AND_FILE_FAILED })
    }

    try {
      const filePreference = getQuery(event).filePreference
      const buffer = await getPypiPackageFileContent(
        packageName,
        version,
        filePath,
        filePreference === 'wheels' || filePreference === 'sdist' ? filePreference : 'all',
      )

      const language = getLanguageFromPath(filePath)
      const contentType = isProbablyBinary(buffer)
        ? 'application/octet-stream'
        : 'text/plain; charset=utf-8'
      const content = contentType === 'application/octet-stream' ? '' : buffer.toString('utf8')
      const html =
        contentType === 'application/octet-stream' ? '' : await highlightCode(content, language)

      let markdownHtml: ReadmeResponse | undefined
      if (language === 'markdown' && contentType !== 'application/octet-stream') {
        try {
          markdownHtml = await renderReadmeHtml(content, packageName)
        } catch {
          markdownHtml = undefined
        }
      }

      return {
        package: packageName,
        version,
        path: filePath,
        language,
        contentType,
        content,
        html,
        lines: content.split('\n').length,
        markdownHtml,
      } satisfies PackageFileContentResponse
    } catch (error: unknown) {
      handleApiError(error, {
        statusCode: 502,
        message: 'Failed to fetch PyPI file content',
      })
    }
  },
  {
    maxAge: CACHE_MAX_AGE_ONE_YEAR,
    getKey: event => {
      const filePreference = getQuery(event).filePreference
      const preference =
        filePreference === 'wheels' || filePreference === 'sdist' ? filePreference : 'all'
      return `pypi-file:v1:${getRouterParam(event, 'name')}/v/${getRouterParam(event, 'version')}/${getRouterParam(event, 'filePath')}:${preference}`
    },
  },
)
