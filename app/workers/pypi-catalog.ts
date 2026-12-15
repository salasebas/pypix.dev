const catalogUrl = 'https://pypi.org/simple/'
const catalogLifetime = 7 * 24 * 60 * 60 * 1000

export async function loadPypiNames() {
  let cache: Cache | undefined
  let cached: Response | undefined
  try {
    cache = await caches.open('pypix-names-v1')
    cached = await cache.match(catalogUrl)
  } catch {
    // Private browsing and storage policies can disable Cache Storage.
  }

  const expiresAt = Number(cached?.headers.get('stored-at')) + catalogLifetime
  if (cached && Date.now() < expiresAt) {
    return { names: (await cached.text()).split('\n'), expiresAt }
  }

  try {
    const response = await fetch(catalogUrl, {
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
    if (cached) return { names: (await cached.text()).split('\n'), expiresAt: Date.now() + 300_000 }
    throw error
  }
}
