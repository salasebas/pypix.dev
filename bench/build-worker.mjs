import { build, loadNuxt } from 'nuxt'

const nuxt = await loadNuxt({
  dev: false,
  overrides: {
    nitro: {
      preset: 'cloudflare-module',
      cloudflare: { nodeCompat: true },
      experimental: { wasm: true },
      storage: {
        'fetch-cache': { driver: 'memory' },
        'payload-cache': { driver: 'memory' },
      },
    },
  },
})
try {
  await build(nuxt)
} finally {
  await nuxt.close()
}
