import { defineConfig } from 'vite'

export default defineConfig(({ command, mode }) =>
  command === 'build' && mode === 'fast'
    ? { ssr: { noExternal: ['preact', 'preact-render-to-string'] } }
    : {},
)
