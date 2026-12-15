import type { SearchRequest, SearchReply } from '../workers/pypi-index'

let worker: Worker | undefined
let sequence = 0

export async function searchPypiNames(
  query: string,
  size: number,
  signal?: AbortSignal | null,
  sort: SearchRequest['sort'] = 'relevance-desc',
  offset = 0,
) {
  signal?.throwIfAborted()
  worker ??= new Worker(new URL('../workers/pypi.worker.ts', import.meta.url), { type: 'module' })
  const current = worker
  const id = ++sequence
  const listeners = new AbortController()
  return new Promise<NonNullable<SearchReply['result']>>((resolve, reject) => {
    const options = { signal: listeners.signal }
    current.addEventListener(
      'message',
      ({ data }: MessageEvent<SearchReply>) => {
        if (data.id !== id) return
        if (data.result) resolve(data.result)
        else reject(new Error('Could not load PyPI packages'))
      },
      options,
    )
    current.addEventListener(
      'error',
      error => {
        current.terminate()
        worker = undefined
        reject(error)
      },
      options,
    )
    signal?.addEventListener('abort', () => reject(signal.reason), options)
    current.postMessage({ id, query, size, sort, offset } satisfies SearchRequest, [])
  }).finally(() => listeners.abort())
}
