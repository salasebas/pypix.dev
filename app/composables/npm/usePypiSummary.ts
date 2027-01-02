import type { MaybeComputedElementRef } from '@vueuse/core'
import { normalizePypiName } from '#shared/utils/pypi'

export interface PypiSummary {
  version: string
  description: string
}

const FAST_SCROLL_DELAY_MS = 120
const loaded = new Map<string, PypiSummary>()

export function usePypiSummary(
  name: MaybeRefOrGetter<string>,
  target: MaybeComputedElementRef,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const project = computed(() => normalizePypiName(toValue(name)))
  const summary = shallowRef(loaded.get(project.value))
  const status = shallowRef<'pending' | 'success' | 'error'>(summary.value ? 'success' : 'pending')
  const isVisible = shallowRef(false)

  useIntersectionObserver(
    target,
    entries => {
      isVisible.value = entries.at(-1)?.isIntersecting ?? false
    },
    { rootMargin: '200px 0px' },
  )

  watch(
    [project, () => isVisible.value && toValue(enabled)],
    async ([current, active], _, onCleanup) => {
      summary.value = loaded.get(current)
      status.value = summary.value ? 'success' : 'pending'
      if (summary.value || !active) return

      const controller = new AbortController()
      onCleanup(() => controller.abort())
      await new Promise(resolve => setTimeout(resolve, FAST_SCROLL_DELAY_MS))
      if (controller.signal.aborted) return
      try {
        const result = await $fetch<PypiSummary>(
          `/api/pypi/summary/${encodeURIComponent(current)}`,
          {
            signal: controller.signal,
            retry: 0,
          },
        )
        loaded.set(current, result)
        if (controller.signal.aborted) return
        summary.value = result
        status.value = 'success'
      } catch {
        if (!controller.signal.aborted) status.value = 'error'
      }
    },
  )

  return { summary, status }
}
