import { createError } from 'h3'
import { buildPypiSearchIndex, type PypiSearchIndex } from '#shared/pypi/name-search'
import { CACHE_MAX_AGE_ONE_DAY, PYPI_BASE } from '#shared/utils/constants'

const LIFETIME_MS = CACHE_MAX_AGE_ONE_DAY * 1000
const RETRY_DELAY_MS = 5 * 60_000

let current: PypiSearchIndex | undefined
let refreshAt = 0
let pending: Promise<PypiSearchIndex> | undefined

async function readProjectNames(body: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const names: string[] = []
  let rest = ''
  let openObjects = 0
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    const entries = (rest + chunk).split('}')
    rest = entries.pop()!
    for (const entry of entries) {
      openObjects += entry.split('{').length - 2
      const name = entry.match(/"name":\s*"([\w.-]+)"/)?.[1]
      if (name) names.push(name)
    }
  }
  if (openObjects || rest.trim()) throw new Error('PyPI returned an incomplete project list')
  if (!names.length) throw new Error('PyPI returned an empty project list')
  return names
}

async function loadIndex() {
  const response = await fetch(`${PYPI_BASE}/simple/`, {
    headers: {
      'Accept': 'application/vnd.pypi.simple.v1+json',
      'User-Agent': 'pypix.dev package search',
    },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok || !response.body)
    throw createError({ statusCode: 503, message: 'PyPI unavailable' })
  return buildPypiSearchIndex(await readProjectNames(response.body))
}

function refreshIndex() {
  pending ??= loadIndex()
    .then(index => {
      current = index
      refreshAt = Date.now() + LIFETIME_MS
      return index
    })
    .catch(error => {
      console.error('[pypi-names] Failed to load the project list:', error)
      refreshAt = Date.now() + RETRY_DELAY_MS
      throw error
    })
    .finally(() => {
      pending = undefined
    })
  return pending
}

export async function getPypiSearchIndex(waitUntil: (task: Promise<unknown>) => void) {
  if (!current) return refreshIndex()
  if (Date.now() >= refreshAt) waitUntil(refreshIndex().catch(() => {}))
  return current
}
