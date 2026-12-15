import { loadPypiNames } from './pypi-catalog'
import {
  buildPypiSearchIndex,
  searchPypiIndex,
  type SearchRequest,
  type SearchReply,
} from './pypi-index'

let catalog: Promise<ReturnType<typeof buildPypiSearchIndex>> | undefined
let expires = 0

self.addEventListener('message', async ({ data }: MessageEvent<SearchRequest>) => {
  const { id, query, size, sort, offset } = data
  if (!catalog || Date.now() >= expires) {
    expires = Infinity
    catalog = loadPypiNames()
      .then(({ names, expiresAt }) => {
        expires = expiresAt
        return buildPypiSearchIndex(names)
      })
      .catch(error => {
        catalog = undefined
        throw error
      })
  }
  try {
    const result = searchPypiIndex(await catalog, query, size, sort, offset)
    self.postMessage({ id, result } satisfies SearchReply, [])
  } catch {
    self.postMessage({ id, result: null } satisfies SearchReply, [])
  }
})
