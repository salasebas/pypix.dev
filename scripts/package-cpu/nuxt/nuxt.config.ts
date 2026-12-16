import { defineNuxtConfig } from 'nuxt/config'

const matrix = process.env.BENCH_MATRIX === '1'
const fast = process.env.BENCH_FAST === '1'

export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  telemetry: false,
  devtools: { enabled: matrix && !fast },
  nitro: { preset: matrix ? 'node-server' : 'node-listener' },
  ...(fast && {
    experimental: { viteEnvironmentApi: true, parallelBuild: true },
    features: { noScripts: 'production' },
    vite: { server: { warmup: { ssrFiles: ['./app.vue'] } } },
  }),
})
