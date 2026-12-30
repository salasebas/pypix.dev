import { decode } from 'ufo'
import {
  resolvePypiArchive,
  handlePypiArchiveError,
  getPypiPackageFileContent,
} from '#server/utils/pypi-files'

export default defineEventHandler(async event => {
  const url = getRequestURL(event)
  const path = decode(url.pathname.match(/^\/api\/pypi\/file\/[^/]+\/v\/[^/]+\/(.+)$/)?.[1])
  if (!path) throw createError({ statusCode: 404, message: ERROR_PACKAGE_VERSION_AND_FILE_FAILED })
  try {
    return await getPypiPackageFileContent(event, await resolvePypiArchive(event, url), path)
  } catch (error) {
    handlePypiArchiveError(error)
  }
})
