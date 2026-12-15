import type { ArchiveQuery, ArchiveReply, ArchiveRequest } from '../workers/pypi-archive.worker'

export function usePypiArchive(query: ComputedRef<ArchiveQuery>) {
  let worker: Worker | undefined
  let id = 0
  let lifetime = new AbortController()

  function close() {
    lifetime.abort()
    worker?.terminate()
    worker = undefined
  }

  watch(
    query,
    () => {
      close()
      lifetime = new AbortController()
    },
    { flush: 'sync' },
  )
  onScopeDispose(close)

  async function inspect(signal: AbortSignal, path?: string) {
    signal.throwIfAborted()
    lifetime.signal.throwIfAborted()
    if (!window.Worker || !window.DecompressionStream) return null
    const listeners = new AbortController()
    try {
      worker ??= new Worker(new URL('../workers/pypi-archive.worker.ts', import.meta.url), {
        type: 'module',
      })
      const current = worker
      const request: ArchiveRequest = { ...query.value, id: ++id, path }
      const options = { signal: listeners.signal }
      return await new Promise<ArchiveReply['result']>((resolve, reject) => {
        current.addEventListener(
          'message',
          ({ data }: MessageEvent<ArchiveReply>) => {
            if (data.id === request.id) resolve(data.result)
          },
          options,
        )
        current.addEventListener(
          'error',
          () => {
            current.terminate()
            worker = undefined
            resolve(null)
          },
          options,
        )
        lifetime.signal.addEventListener(
          'abort',
          () => reject(new DOMException('Archive closed', 'AbortError')),
          options,
        )
        signal.addEventListener(
          'abort',
          () => {
            if (!path) {
              current.terminate()
              worker = undefined
            }
            reject(signal.reason)
          },
          options,
        )
        current.postMessage(request, [])
      })
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError'))
        throw error
      return null
    } finally {
      listeners.abort()
    }
  }

  return {
    async tree(url: string, signal: AbortSignal) {
      const result = await inspect(signal)
      return result && 'tree' in result ? result : $fetch<PackageFileTreeResponse>(url, { signal })
    },
    async file(url: string, path: string, signal: AbortSignal) {
      const result = await inspect(signal, path)
      if (result && 'path' in result) return result
      try {
        return await $fetch<PackageFileContentResponse>(url, { signal })
      } catch (error) {
        if (result && 'plain' in result && !signal.aborted) return result.plain
        throw error
      }
    },
  }
}
