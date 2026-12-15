import type { SortOption } from '#shared/types/preferences'

export function useSearch(
  query: MaybeRefOrGetter<string>,
  size: MaybeRefOrGetter<number> = 25,
  sort: MaybeRefOrGetter<SortOption> = 'relevance-desc',
  offset: MaybeRefOrGetter<number> = 0,
) {
  const data = shallowRef<NpmSearchResponse>(emptySearchResponse())
  const status = shallowRef<'idle' | 'pending' | 'success' | 'error'>('idle')
  const term = computed(() => toValue(query).trim())
  const attempt = shallowRef(0)

  onMounted(() => {
    watch(
      [term, () => toValue(size), () => toValue(sort), () => toValue(offset), attempt],
      async ([q, count, order, start], [previous, , , previousStart], onCleanup) => {
        if (q !== previous || start !== previousStart) data.value = emptySearchResponse()
        if (!q) {
          status.value = 'idle'
          return
        }
        const controller = new AbortController()
        onCleanup(() => controller.abort())
        status.value = 'pending'
        try {
          const { names, total } = await searchPypiNames(q, count, controller.signal, order, start)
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
    retry: () => {
      attempt.value++
    },
    isLoadingMore: computed(() => status.value === 'pending' && data.value.objects.length > 0),
    hasMore: computed(() => toValue(offset) + data.value.objects.length < data.value.total),
  }
}
