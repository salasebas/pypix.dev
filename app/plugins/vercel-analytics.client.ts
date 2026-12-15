export default defineNuxtPlugin({
  enforce: 'pre',
  env: { islands: false },
  setup() {
    if (import.meta.test || import.meta.dev) {
      return
    }

    window.va = function (...params) {
      ;(window.vaq = window.vaq || []).push(params)
    }

    useScript({
      'src': '/_v/script.js',
      'data-endpoint': '/_v',
    })
  },
})

declare global {
  interface Window {
    va?: (event: string, properties?: unknown) => void
    vaq?: [string, unknown?][]
  }
}
