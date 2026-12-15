import type { SortOption } from '#shared/types/preferences'

const popular = new Map(
  [
    'requests',
    'fastapi',
    'django',
    'numpy',
    'pydantic',
    'pandas',
    'flask',
    'pytest',
    'scipy',
    'matplotlib',
    'sqlalchemy',
    'torch',
    'transformers',
    'beautifulsoup4',
    'click',
    'rich',
    'typer',
    'httpx',
    'uvicorn',
    'starlette',
  ].map((name, rank) => [name, rank]),
)

export function normalizePypiSearchTerm(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s._-]+/g, '-')
}

export function buildPypiSearchIndex(names: string[]) {
  return { names, normalized: names.map(normalizePypiSearchTerm) }
}

export function searchPypiIndex(
  index: ReturnType<typeof buildPypiSearchIndex>,
  query: string,
  size: number,
  sort: SortOption = 'relevance-desc',
  offset = 0,
) {
  const term = normalizePypiSearchTerm(query)
  if (!term) return { names: [], total: 0 }

  const matches = new Map<string, string>()
  for (const [i, key] of index.normalized.entries()) {
    if (key.includes(term) && !matches.has(key)) matches.set(key, index.names[i]!)
  }

  const token = '-' + term
  function rank(key: string) {
    if (key === term) return -1
    if (key.startsWith(term)) return popular.get(key) ?? popular.size
    return key.includes(token) ? popular.size + 1 : popular.size + 2
  }

  const keys = [...matches.keys()]
  if (sort === 'name-asc' || sort === 'name-desc') {
    keys.sort((a, b) => matches.get(a)!.localeCompare(matches.get(b)!))
    if (sort === 'name-desc') keys.reverse()
  } else {
    keys.sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b))
    if (sort === 'relevance-asc') keys.reverse()
  }
  return {
    names: keys.slice(offset, offset + size).map(key => matches.get(key)!),
    total: keys.length,
  }
}

export type SearchRequest = {
  id: number
  query: string
  size: number
  sort: SortOption
  offset: number
}
export type SearchReply = { id: number; result: ReturnType<typeof searchPypiIndex> | null }
