import {
  resolvePypiArchive,
  handlePypiArchiveError,
  getPypiPackageFileTree,
} from '#server/utils/pypi-files'

export default defineEventHandler(async event => {
  try {
    return await getPypiPackageFileTree(event, await resolvePypiArchive(event))
  } catch (error) {
    handlePypiArchiveError(error)
  }
})
