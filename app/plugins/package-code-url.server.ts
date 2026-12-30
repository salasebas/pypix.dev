export default defineNuxtPlugin({
  name: 'package-code-url',
  // Nuxt's router reads the SSR URL at order -20, before hydration uses payload.path.
  order: -21,
  setup({ ssrContext, payload }) {
    if (!ssrContext || ssrContext.error) return
    if (!/^\/package(?:-code|\/code)\//.test(ssrContext.url)) return

    const { pathname, search } = useRequestURL()
    ssrContext.url = pathname + search
    payload.path = ssrContext.url
  },
})
