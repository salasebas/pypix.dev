import type { LocationQuery } from 'vue-router'
import { PLATFORMS, PYTHON_VERSIONS, type PlatformId } from '#shared/pypi/environment'
import { createPypiRegistry } from '#shared/pypi/registry'
import { resolveDependencies } from '#shared/pypi/resolver'
import type { ComparisonPackage } from '#shared/types/comparison'
import type {
  DependencyResolution,
  ResolutionEnvironment,
} from '#shared/types/dependency-resolution'

export type ResolutionState = DependencyResolution | { status: 'pending' }

const DEFAULT_PYTHON = '3.14'
const DAY_MS = 24 * 60 * 60 * 1000
const TIMEOUT_MS = 60_000

export function releaseKey({ name, version }: Pick<ComparisonPackage, 'name' | 'version'>) {
  return `${normalizePypiName(name)}@${version}`
}

function toUtcDate(time: number) {
  return new Date(time).toISOString().slice(0, 10)
}

function latestCompleteDate() {
  return toUtcDate(Date.now() - DAY_MS)
}

function isPastDate(value: string) {
  const time = Date.parse(`${value}T00:00:00Z`)
  return time <= Date.now() && toUtcDate(time) === value
}

function readEnvironment(query: LocationQuery): ResolutionEnvironment {
  const read = (name: string) => String(query[name] ?? '')
  const platform = read('platform')
  const date = read('date')
  const extras = read('extras')
    .split(',')
    .map(normalizePypiName)
    .filter(extra => /^[a-z0-9-]+$/.test(extra))
  return {
    python: PYTHON_VERSIONS.find(version => version === read('python')) ?? DEFAULT_PYTHON,
    platform: Object.hasOwn(PLATFORMS, platform) ? (platform as PlatformId) : 'linux',
    date: isPastDate(date) ? date : latestCompleteDate(),
    extras: [...new Set(extras)].sort(),
  }
}

/** Resolves dependency graphs in the browser for the environment stored in the URL. */
export function useDependencyResolution() {
  const route = useRoute()
  const router = useRouter()
  const current = shallowRef(readEnvironment(route.query))
  const environment = computed({
    get: () => current.value,
    set(value) {
      current.value = value
      const { python, platform, date, extras } = value
      const query = {
        ...route.query,
        python,
        platform,
        date,
        extras: extras.join(',') || undefined,
      }
      void router.replace({ query, hash: route.hash })
    },
  })
  watch(
    () => route.query,
    query => {
      current.value = readEnvironment(query)
    },
  )

  const resolutions = shallowReactive(new Map<string, ResolutionState>())
  const isResolving = computed(() =>
    [...resolutions.values()].some(({ status }) => status === 'pending'),
  )
  let controller = new AbortController()

  function reset() {
    controller.abort()
    controller = new AbortController()
    resolutions.clear()
  }

  watch(() => JSON.stringify(environment.value), reset)
  onScopeDispose(reset)

  async function calculate(releases: ComparisonPackage[]) {
    const target = environment.value
    environment.value = target

    const { signal } = controller
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
    const loadCandidates = createPypiRegistry(target, (url, headers) =>
      fetch(url, { headers, signal: deadline }),
    )
    await Promise.all(
      releases.map(async release => {
        const key = releaseKey(release)
        const status = resolutions.get(key)?.status
        if (status && status !== 'incomplete') return
        resolutions.set(key, { status: 'pending' })
        const resolution = await resolveDependencies(release, target, loadCandidates).catch(
          (): DependencyResolution => ({ status: 'incomplete' }),
        )
        if (!signal.aborted) resolutions.set(key, resolution)
      }),
    )
  }

  return { environment, resolutions, isResolving, calculate }
}
