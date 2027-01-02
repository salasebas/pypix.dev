import * as v from 'valibot'
import { searchPypiIndex } from '#shared/pypi/name-search'
import { getPypiSearchIndex } from '#server/utils/pypi-names'

const integer = (min: number, max: number) =>
  v.pipe(v.string(), v.digits(), v.transform(Number), v.minValue(min), v.maxValue(max))

const QuerySchema = v.object({
  q: v.pipe(v.string(), v.maxLength(200)),
  size: v.optional(integer(1, 25_000), '25'),
  offset: v.optional(integer(0, 10_000_000), '0'),
  sort: v.optional(
    v.picklist(['relevance-desc', 'relevance-asc', 'name-asc', 'name-desc']),
    'relevance-desc',
  ),
})

export default defineEventHandler(async event => {
  try {
    const { q, size, offset, sort } = v.parse(QuerySchema, getQuery(event))
    const index = await getPypiSearchIndex(task => event.waitUntil(task))
    setResponseHeader(
      event,
      'Cache-Control',
      'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
    )
    return searchPypiIndex(index, q, size, sort, offset)
  } catch (error: unknown) {
    setResponseHeader(event, 'Cache-Control', 'no-store')
    handleApiError(error, { statusCode: 503, message: 'PyPI project names unavailable' })
  }
})
