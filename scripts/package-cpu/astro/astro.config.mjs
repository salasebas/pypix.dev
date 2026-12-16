import node from '@astrojs/node'
import { defineConfig } from 'astro/config'

const matrix = process.env.BENCH_MATRIX === '1'
const fast = process.env.BENCH_FAST === '1'

export default defineConfig({
  output: 'server',
  adapter: node({ mode: matrix ? 'standalone' : 'middleware', experimentalDisableStreaming: fast }),
  ...(fast && {
    devToolbar: { enabled: false },
    vite: { server: { warmup: { ssrFiles: ['./src/pages/index.astro'] } } },
  }),
})
