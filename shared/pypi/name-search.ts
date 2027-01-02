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

function joinLines(lines: string[]) {
  const starts = new Uint32Array(lines.length + 1)
  let start = 0
  for (const [i, line] of lines.entries()) {
    starts[i] = start
    start += line.length + 1
  }
  starts[lines.length] = start
  return { text: lines.join('\n') + '\n', starts }
}

export function buildPypiSearchIndex(projects: string[]) {
  const all = projects.map(normalizePypiSearchTerm)
  const order = Uint32Array.from(all.keys())
  const isSorted = all.every((key, i) => i === 0 || all[i - 1]! <= key)
  if (!isSorted) order.sort((a, b) => (all[a]! < all[b]! ? -1 : all[a]! > all[b]! ? 1 : a - b))

  const keys: string[] = []
  const names: string[] = []
  for (const i of order) {
    if (all[i] === keys.at(-1)) continue
    keys.push(all[i]!)
    names.push(projects[i]!)
  }
  return { keys: joinLines(keys), names: joinLines(names) }
}

export type PypiSearchIndex = ReturnType<typeof buildPypiSearchIndex>

function findEntry(starts: Uint32Array, position: number, from: number) {
  let low = from
  let high = starts.length - 1
  while (low + 1 < high) {
    const middle = (low + high) >> 1
    if (starts[middle]! <= position) low = middle
    else high = middle
  }
  return low
}

export function searchPypiIndex(
  { keys: { text, starts }, names }: PypiSearchIndex,
  query: string,
  size: number,
  sort: SortOption = 'relevance-desc',
  offset = 0,
) {
  const term = normalizePypiSearchTerm(query)
  if (!term) return { names: [], total: 0 }

  const token = '-' + term
  function rank(key: string, isPrefix: boolean) {
    if (key === term) return 0
    if (isPrefix) return 1 + (popular.get(key) ?? popular.size)
    return popular.size + (key.includes(token) ? 2 : 3)
  }

  const byName = sort === 'name-asc' || sort === 'name-desc'
  const alphabetical: number[] = []
  const byRankAndLength: number[][][] = []
  let entry = 0
  let position = text.indexOf(term)
  while (position !== -1) {
    entry = findEntry(starts, position, entry)
    const start = starts[entry]!
    const end = starts[entry + 1]! - 1
    if (byName) {
      alphabetical.push(entry)
    } else {
      const lengths = (byRankAndLength[rank(text.slice(start, end), position === start)] ??= [])
      const group = (lengths[end - start] ??= [])
      group.push(entry)
    }
    position = text.indexOf(term, end)
  }

  const matches = byName ? alphabetical : byRankAndLength.flat(2)
  if (sort === 'name-desc' || sort === 'relevance-asc') matches.reverse()
  return {
    names: matches
      .slice(offset, offset + size)
      .map(match => names.text.slice(names.starts[match], names.starts[match + 1]! - 1)),
    total: matches.length,
  }
}
