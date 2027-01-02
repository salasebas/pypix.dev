import { fetchReleaseNotes } from '#server/utils/release-notes'

export default defineEventHandler(async event => {
  try {
    return await fetchReleaseNotes(
      event,
      getRouterParam(event, 'name') ?? '',
      getRouterParam(event, 'version', { decode: true }) ?? '',
    )
  } catch (error: unknown) {
    handleApiError(error, { statusCode: 503, message: 'Release notes are unavailable' })
  }
})
