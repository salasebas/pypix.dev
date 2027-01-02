import { parseWheelTags } from '#shared/utils/wheel-tags'

const IMPLEMENTATIONS = [
  ['cp', 'CPython'],
  ['py', 'Python'],
  ['pypy', 'PyPy'],
  ['pp', 'PyPy'],
  ['graalpy', 'GraalPy'],
  ['ip', 'IronPython'],
] as const

const PLATFORMS = [
  [/^manylinux(?:_\d+_\d+|\d+)_(.+)$/, 'Linux (glibc)'],
  [/^musllinux_\d+_\d+_(.+)$/, 'Linux (musl)'],
  [/^linux_(.+)$/, 'Linux'],
  [/^macosx_\d+_\d+_(.+)$/, 'macOS'],
  [/^win_(.+)$/, 'Windows'],
  [/^win(32)$/, 'Windows'],
  [/^ios_\d+_\d+_(.+)$/, 'iOS'],
  [/^android_\d+_(.+)$/, 'Android'],
  [/^(?:pyodide|pyemscripten|emscripten)_\d+_\d+(?:_\d+)?_(.+)$/, 'Pyodide'],
] as const

function interpreters(pythonTag: string, abiTag: string) {
  return pythonTag.split('.').flatMap(python => {
    const [, prefix, major, minor] = python.match(/^([a-z]+)(\d)(\d*)$/) ?? []
    const implementation = IMPLEMENTATIONS.find(([tag]) => tag === prefix)?.[1]
    if (!implementation) return python
    const version = `${implementation} ${major}${minor ? `.${minor}` : ''}`
    if (prefix === 'py') return minor ? `${version}+` : version
    if (prefix !== 'cp') return version
    return abiTag.split('.').map(abi => {
      if (abi === 'abi3') return `${version}+`
      if (abi === 'abi3t') return `${version}t+`
      return /^cp\d+t$/.test(abi) ? `${version}t` : version
    })
  })
}

function targets(platformTag: string) {
  return platformTag.split('.').flatMap(tag => {
    for (const [pattern, platform] of PLATFORMS) {
      const architecture = tag.match(pattern)?.[1]
      if (!architecture) continue
      if (architecture === 'universal2') return [`${platform} arm64`, `${platform} x86_64`]
      return `${platform} ${architecture === '32' ? 'x86' : architecture}`
    }
    return tag
  })
}

export function wheelCoverage(files: { filename?: string; type?: string }[]) {
  const counts = new Map<string, Map<string, number>>()
  const pythons = new Set<string>()
  const published = { wheels: 0, sources: 0, others: 0 }

  for (const { filename, type } of files) {
    const tags = parseWheelTags(filename)
    if (!tags) {
      published[type === 'sdist' ? 'sources' : 'others']++
      continue
    }
    published.wheels++
    const supported = new Set(interpreters(tags.python, tags.abi))
    for (const target of new Set(targets(tags.platform))) {
      const row = counts.get(target) ?? new Map<string, number>()
      counts.set(target, row)
      for (const python of supported) {
        pythons.add(python)
        row.set(python, (row.get(python) ?? 0) + 1)
      }
    }
  }

  const { compare } = new Intl.Collator('en', { numeric: true })
  const columns = Array.from(pythons).sort(compare)
  return {
    published,
    pythons: columns,
    platforms: Array.from(counts.keys())
      .sort((a, b) => Number(b === 'any') - Number(a === 'any') || compare(a, b))
      .map(platform => ({
        platform,
        wheels: columns.map(python => counts.get(platform)?.get(python) ?? 0),
      })),
  }
}
