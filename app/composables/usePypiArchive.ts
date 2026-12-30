import type { DiffOptions } from '#shared/utils/diff'
import type {
  ArchiveOutcome,
  ArchiveQuery,
  ArchiveReply,
  ArchiveRequest,
  ArchiveResults,
  ComparisonQuery,
} from '../workers/pypi-archive.worker'

const UNAVAILABLE = { status: 502 }

type Payload<Kind> = Omit<
  Extract<ArchiveRequest, { kind: Kind }>,
  'id' | 'kind' | keyof ArchiveQuery | keyof ComparisonQuery
>

function useArchiveWorker(query: ComputedRef<ArchiveQuery | ComparisonQuery>) {
  let worker: Worker | undefined
  let id = 0
  let lifetime = new AbortController()

  function close() {
    lifetime.abort()
    worker?.terminate()
    worker = undefined
  }

  watch(
    () => JSON.stringify(query.value),
    () => {
      close()
      lifetime = new AbortController()
    },
    { flush: 'sync' },
  )
  onScopeDispose(close)

  return async function inspect<Kind extends keyof ArchiveResults>(
    kind: Kind,
    payload: Payload<Kind>,
    signal: AbortSignal,
  ): Promise<ArchiveOutcome<ArchiveResults[Kind]>> {
    signal.throwIfAborted()
    lifetime.signal.throwIfAborted()
    if (!window.Worker || !window.DecompressionStream) return UNAVAILABLE
    const listeners = new AbortController()
    try {
      worker ??= new Worker(new URL('../workers/pypi-archive.worker.ts', import.meta.url), {
        type: 'module',
      })
      const current = worker
      const request = { ...query.value, ...payload, kind, id: ++id }
      const listener = { signal: listeners.signal }
      return await new Promise<ArchiveOutcome<ArchiveResults[Kind]>>((resolve, reject) => {
        current.addEventListener(
          'message',
          ({ data }: MessageEvent<ArchiveReply & ArchiveOutcome<ArchiveResults[Kind]>>) => {
            if (data.id === request.id) resolve(data)
          },
          listener,
        )
        current.addEventListener(
          'error',
          () => {
            current.terminate()
            worker = undefined
            resolve(UNAVAILABLE)
          },
          listener,
        )
        lifetime.signal.addEventListener(
          'abort',
          () => reject(new DOMException('Archive closed', 'AbortError')),
          listener,
        )
        signal.addEventListener(
          'abort',
          () => {
            if (kind === 'tree' || kind === 'comparison') {
              current.terminate()
              worker = undefined
            }
            reject(signal.reason)
          },
          listener,
        )
        current.postMessage(request, [])
      })
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError'))
        throw error
      return UNAVAILABLE
    } finally {
      listeners.abort()
    }
  }
}

export function usePypiArchive(query: ComputedRef<ArchiveQuery>) {
  const inspect = useArchiveWorker(query)

  return {
    async tree(url: string, signal: AbortSignal) {
      const outcome = await inspect('tree', {}, signal)
      return 'result' in outcome ? outcome.result : $fetch<PackageFileTreeResponse>(url, { signal })
    },
    async file(url: string, path: string, signal: AbortSignal) {
      const outcome = await inspect('file', { path }, signal)
      const local = 'result' in outcome ? outcome.result : null
      if (local?.highlighted) return local.content
      try {
        return await $fetch<PackageFileContentResponse>(url, { signal })
      } catch (error) {
        if (local && !signal.aborted) return local.content
        throw error
      }
    },
  }
}

export function usePypiComparison(query: ComputedRef<ComparisonQuery>) {
  const inspect = useArchiveWorker(query)

  function unwrap<Result>(outcome: ArchiveOutcome<Result>): Result {
    if ('status' in outcome) throw createError({ statusCode: outcome.status })
    return outcome.result
  }

  return {
    releases: async (signal: AbortSignal) => unwrap(await inspect('comparison', {}, signal)),
    file: async (path: string, options: DiffOptions, signal: AbortSignal) =>
      unwrap(await inspect('fileDiff', { path, options }, signal)),
  }
}
