import type { SortOption } from '#shared/types/preferences'

export function searchPypiNames(
  q: string,
  size: number,
  signal?: AbortSignal | null,
  sort: SortOption = 'relevance-desc',
  offset = 0,
) {
  const supportedSort =
    sort === 'name-asc' || sort === 'name-desc' || sort === 'relevance-asc' ? sort : undefined
  return $fetch('/api/pypi/names', {
    query: { q, size, sort: supportedSort, offset: offset || undefined },
    signal: signal ?? undefined,
    retry: 0,
  })
}
