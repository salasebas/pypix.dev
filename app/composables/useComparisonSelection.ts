import { useRouteQuery } from '@vueuse/router'

export const NO_DEPENDENCY_ID = '__no_dependency__'

export function comparisonRelease(spec: string) {
  const [name = '', version] = spec.split('@')
  return { name, version }
}

export function isComparisonSpec(spec: string) {
  return /^[a-z0-9][\w.-]*(?:@[a-z0-9][\w.!+-]*)?$/i.test(spec)
}

export function useComparisonSelection() {
  const query = useRouteQuery<string | string[]>('packages', '', { mode: 'push' })
  return computed<string[]>({
    get() {
      const specs = (Array.isArray(query.value) ? query.value : [query.value])
        .flatMap(value => value?.split(',') ?? [])
        .map(spec => spec.trim())
        .filter(spec => spec === NO_DEPENDENCY_ID || isComparisonSpec(spec))
      const selected = [...new Set(specs)].slice(0, MAX_PACKAGE_SELECTION)
      return selected.includes(NO_DEPENDENCY_ID)
        ? [...selected.filter(spec => spec !== NO_DEPENDENCY_ID), NO_DEPENDENCY_ID]
        : selected
    },
    set(specs) {
      query.value = specs.join(',')
    },
  })
}
