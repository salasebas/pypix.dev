import type { SortOption } from '#shared/types/preferences'

export function useSearch(
  query: MaybeRefOrGetter<string>,
  size: MaybeRefOrGetter<number> = 25,
  sort: MaybeRefOrGetter<SortOption> = 'relevance-desc',
) {
  const data = shallowRef<NpmSearchResponse>(emptySearchResponse())
  const status = shallowRef<'idle' | 'pending' | 'success' | 'error'>('idle')
  const term = computed(() => toValue(query).trim())
  const limit = computed(() => toValue(size))

  onMounted(() => {
    watch(
      [term, limit, () => toValue(sort)],
      async ([q, count, order], [previous], onCleanup) => {
        if (q !== previous) data.value = emptySearchResponse()
        if (!q) {
          status.value = 'idle'
          return
        }
        const controller = new AbortController()
        onCleanup(() => controller.abort())
        status.value = 'pending'
        try {
          const { names, total } = await searchPypiNames(q, count, controller.signal, order)
          if (controller.signal.aborted) return
          data.value = {
            source: 'pypi',
            objects: names.map(name => ({
              package: {
                name,
                version: '',
                date: '',
                links: { npm: `https://pypi.org/project/${encodeURIComponent(name)}/` },
              },
              updated: '',
            })),
            total,
            isStale: false,
            time: new Date().toISOString(),
          }
          status.value = 'success'
        } catch {
          if (!controller.signal.aborted) status.value = 'error'
        }
      },
      { immediate: true },
    )
  })

  return {
    data,
    status,
    isLoadingMore: computed(() => status.value === 'pending' && data.value.objects.length > 0),
    hasMore: computed(() => data.value.objects.length < data.value.total),
  }
}
