import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { build, createNitro } from 'nitropack'
import { loadNuxtConfig } from 'nuxt/kit'

process.env.NITRO_PRESET = 'cloudflare-module'

async function deploy(rootDir: string, shared: boolean) {
  const { nitro: config } = await loadNuxtConfig({})
  const storage = config.storage
  assert(storage)
  if (!shared) delete storage['fetch-cache:repo']
  const nitro = await createNitro({
    rootDir,
    preset: 'cloudflare-module',
    compatibilityDate: '2026-01-31',
    alias: { '#server': resolve('server'), '#shared': resolve('shared') },
    plugins: [resolve('server/plugins/fetch-cache.ts')],
    handlers: [{ route: '/', handler: resolve('test/fixtures/repo-cache/handler.ts') }],
    storage,
    logLevel: 0,
  })
  try {
    await build(nitro)
    const worker = (await import(join(nitro.options.output.serverDir, 'index.mjs'))).default
    return async (headers?: HeadersInit) => {
      const pending: Promise<unknown>[] = []
      const request = new Request('https://pypix.dev/', { headers })
      const result: Response = await worker.fetch(
        request,
        {},
        {
          waitUntil: (promise: Promise<unknown>) => pending.push(promise),
        },
      )
      await Promise.all(pending)
      assert.equal(result.status, 200)
      return result.json()
    }
  } finally {
    await nitro.close()
  }
}

for (const shared of [false, true]) {
  test(shared ? 'shared repository cache' : 'per-instance LRU control', async t => {
    const root = await mkdtemp(join(tmpdir(), 'repo-cache-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    const entries = new Map<string, Response>()
    Object.assign(globalThis, {
      caches: {
        default: {
          match: async (url: string) => entries.get(url)?.clone(),
          put: async (url: string, value: Response) => entries.set(url, value),
        },
      },
    })
    const first = await deploy(join(root, 'first'), shared)
    const second = await deploy(join(root, 'second'), shared)
    let stars = 1
    const origin = t.mock.method(globalThis, 'fetch', () => Response.json({ stars: stars++ }))
    await first()
    await first()
    await second()
    assert.equal(origin.mock.callCount(), shared ? 1 : 2)
    if (!shared) return
    assert.equal((await second({ authorization: 'Bearer private' })).data.stars, 2)
    assert.equal((await second()).data.stars, 1)
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 10801000 })
    const stale = await second()
    assert.equal(stale.isStale, true)
    assert.equal(stale.data.stars, 1)
    assert.equal((await second()).data.stars, 3)
    assert.equal(origin.mock.callCount(), 3)
  })
}
