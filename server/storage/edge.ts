interface EdgeCache {
  match(key: string): Promise<Response | undefined>
  put(key: string, value: Response): Promise<void>
  delete(key: string): Promise<boolean>
}

declare const caches: { default: EdgeCache }

export default function edgeStorage({ buildId }: { buildId: string }) {
  function url(key: string) {
    const shared =
      key.startsWith('pypi-metadata:') || /^nitro:functions:pypi-(?:readme|files?):/.test(key)
    return `https://pypix.dev/__cache/${shared ? 'pypi-v1' : buildId}/${encodeURIComponent(key)}`
  }

  return {
    name: 'edge',
    async hasItem(key: string) {
      return !!(await caches.default.match(url(key)))
    },
    async getItem(key: string) {
      const response = await caches.default.match(url(key))
      return response ? response.text() : null
    },
    async setItem(key: string, value: string, options: { ttl?: number }) {
      const ttl = options.ttl ?? 86400
      await caches.default.put(
        url(key),
        new Response(value, { headers: { 'Cache-Control': `max-age=${ttl}` } }),
      )
    },
    async removeItem(key: string) {
      await caches.default.delete(url(key))
    },
  }
}
