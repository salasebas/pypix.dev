import { fetchPypiIndex } from '#server/utils/pypi-index'

export default defineEventHandler(async event => {
  const { status } = await fetchPypiIndex(getRouterParam(event, 'name') ?? '')
  return { status }
})
