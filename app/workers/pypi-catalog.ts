const catalogUrl = 'https://pypi.org/simple/'
const catalogCache = 'pypix-names-v1'
const day = 24 * 60 * 60 * 1000
const catalogLifetime = 7 * day
const retryDelay = 5 * 60 * 1000

export async function loadPypiNames() {
  let cache: Cache | undefined
  let locks: LockManager | undefined
  try {
    cache = await caches.open(catalogCache)
    locks = globalThis.navigator?.locks
  } catch {
    // Private browsing and storage policies can disable Cache Storage and Web Locks.
  }

  if (locks) return locks.request(catalogCache, () => readCatalog(cache))
  return readCatalog(cache)
}

async function readCatalog(cache?: Cache) {
  const cached = await cache?.match(catalogUrl).catch(() => undefined)
  const expiresAt = Number(cached?.headers.get('stored-at')) + catalogLifetime
  if (cached && Date.now() < expiresAt) {
    return { names: (await cached.text()).split('\n'), expiresAt }
  }

  let response: Response | undefined
  try {
    response = await fetch(catalogUrl, {
      headers: { Accept: 'application/vnd.pypi.simple.v1+json' },
      signal: AbortSignal.timeout(60000),
    })
    if (!response.ok) throw new Error(`PyPI returned ${response.status}`)
    const { projects }: { projects: { name: string }[] } = await response.json()
    if (!projects.length) throw new Error('Empty PyPI catalog')
    const names = projects.map(project => project.name)
    const storedAt = Date.now()
    if (cache) {
      const compact = new Response(names.join('\n'), {
        headers: { 'stored-at': String(storedAt) },
      })
      await cache.put(catalogUrl, compact).catch(() => {})
    }
    return { names, expiresAt: storedAt + catalogLifetime }
  } catch (error) {
    const status = response?.status
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) throw error
    const staleUntil = expiresAt + day
    if (!cached || Date.now() >= staleUntil) throw error
    return {
      names: (await cached.text()).split('\n'),
      expiresAt: Math.min(Date.now() + retryDelay, staleUntil),
    }
  }
}
