import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig(({ command, mode }) => ({
  plugins: [svelte({ configFile: false })],
  ssr: command === 'build' && mode === 'fast' ? { noExternal: true } : undefined,
}))
