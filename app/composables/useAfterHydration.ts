/**
 * Holds `initial`, the value the server rendered, until the page hydrates, then follows `source`.
 * Use it to render a choice saved in the browser, which the server can't know.
 */
export function useAfterHydration<T>(source: Ref<T>, initial: T) {
  const isHydrated = shallowRef(import.meta.client && !useNuxtApp().isHydrating)
  onMounted(() => {
    isHydrated.value = true
  })

  return computed<T>({
    get: () => (isHydrated.value ? source.value : initial),
    set: value => {
      source.value = value
    },
  })
}
