import {
  resolvePypiArchive,
  handlePypiArchiveError,
  getPypiPackageFileContent,
} from '#server/utils/pypi-files'

export default defineEventHandler(async event => {
  const path = getRouterParam(event, 'filePath', { decode: true })
  if (!path) throw createError({ statusCode: 404, message: ERROR_PACKAGE_VERSION_AND_FILE_FAILED })
  try {
    return await getPypiPackageFileContent(event, await resolvePypiArchive(event), path)
  } catch (error) {
    handlePypiArchiveError(error)
  }
})
