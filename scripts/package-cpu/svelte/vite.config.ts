import adapter from '@sveltejs/adapter-node'
import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  plugins: [sveltekit({ adapter: adapter() })],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT ?? 5173),
    strictPort: true,
    warmup: mode === 'fast' ? { ssrFiles: ['./src/routes/+page.*'] } : undefined,
  },
}))
