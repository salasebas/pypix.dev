import { defineNuxtModule } from 'nuxt/kit'

export default defineNuxtModule({
  meta: { name: 'deno-doc' },
  setup(_options, nuxt) {
    nuxt.hook('nitro:init', nitro => {
      if (nitro.options.preset !== 'cloudflare-module') return

      nitro.hooks.hook('rollup:before', (_, config) => {
        config.plugins?.push({
          name: 'deno-doc-worker-wasm',
          transform(code: string, id: string) {
            if (!id.endsWith('/deno_doc_wasm.generated.js')) return

            const load = /const \{ instance \} = await loader\.load\([^;]+\);/
            if (!load.test(code)) throw new Error('Unexpected @deno/doc WASM loader')

            return `
              import wasmModule from './deno_doc_wasm_bg.wasm?module'
              let instance
              ${code.replace(load, 'instance ??= new WebAssembly.Instance(wasmModule, imports);')}
            `
          },
        })
      })
    })
  },
})
