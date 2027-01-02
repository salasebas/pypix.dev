export const MAX_PACKAGE_SELECTION = 10

export const usePackageSelection = createSharedComposable(function usePackageSelection() {
  const selectedPackagesParam = useRouteQuery<string>('selection', '', { mode: 'replace' })

  // Parse URL param into array of package names
  const selectedPackages = computed<string[]>({
    get() {
      const raw = selectedPackagesParam.value
      if (!raw) return []
      return raw
        .split(',')
        .map(p => p.trim())
        .filter(Boolean)
        .slice(0, MAX_PACKAGE_SELECTION)
    },
    set(pkgs: string[]) {
      // Ensure all items are strings before joining
      const validPkgs = (Array.isArray(pkgs) ? pkgs : []).map(p => p.trim()).filter(Boolean)
      selectedPackagesParam.value = validPkgs.length > 0 ? validPkgs.join(',') : ''
    },
  })

  const canSelectMore = computed(() => selectedPackages.value.length < MAX_PACKAGE_SELECTION)

  function isPackageSelected(packageName: string): boolean {
    return selectedPackages.value.includes(packageName.trim())
  }

  function togglePackageSelection(packageName: string) {
    const safeName = packageName.trim()
    if (!safeName) return

    const pkgs = [...selectedPackages.value]
    const idx = pkgs.indexOf(safeName)
    if (idx !== -1) {
      pkgs.splice(idx, 1)
    } else {
      if (pkgs.length < MAX_PACKAGE_SELECTION) pkgs.push(safeName)
    }
    selectedPackages.value = pkgs
  }

  function clearSelectedPackages() {
    selectedPackages.value = []
  }

  return {
    selectedPackages,
    selectedPackagesParam,
    canSelectMore,
    clearSelectedPackages,
    isPackageSelected,
    togglePackageSelection,
  }
})
