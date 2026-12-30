import { afterEach, expect, it, vi } from 'vitest'
import { usePypiComparison } from '~/composables/usePypiArchive'

class SilentWorker extends EventTarget {
  static current: SilentWorker
  requests: { id: number }[] = []
  terminate = vi.fn()
  constructor() {
    super()
    SilentWorker.current = this
  }
  postMessage(request: { id: number }) {
    this.requests.push(request)
  }
  reply(outcome: object) {
    const { id } = this.requests.at(-1)!
    this.dispatchEvent(new MessageEvent('message', { data: { id, ...outcome } }))
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function compare() {
  vi.stubGlobal('Worker', SilentWorker)
  const settings = ref({ preference: 'all' as const, theme: 'dark' })
  const comparison = usePypiComparison(
    computed(() => ({
      name: 'demo',
      from: '1',
      to: '2',
      preference: settings.value.preference,
    })),
  )
  return { settings, result: comparison.releases(new AbortController().signal) }
}

it('keeps a running comparison when an unrelated setting changes', async () => {
  const { settings, result } = compare()
  settings.value = { ...settings.value, theme: 'light' }

  expect(SilentWorker.current.terminate).not.toHaveBeenCalled()
  SilentWorker.current.reply({ result: { package: 'demo' } })
  await expect(result).resolves.toEqual({ package: 'demo' })
})

it('passes on why the releases could not be compared', async () => {
  const { result } = compare()
  SilentWorker.current.reply({ status: 413 })

  await expect(result).rejects.toMatchObject({ statusCode: 413 })
})
