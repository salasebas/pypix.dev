import { expect, it } from 'vitest'

it('finishes both transitions when returning home before search finishes rendering', async () => {
  const nuxt = useNuxtApp()
  const router = useRouter()
  await router.push('/')

  const transitions: ViewTransition[] = []
  const unsubscribe = nuxt.hook('page:view-transition:start', transition => {
    transitions.push(transition)
  })
  try {
    await router.push('/search?q=django')
    await router.push('/')
    await nuxt.callHook('page:finish')

    expect(transitions).toHaveLength(2)
    await Promise.all(transitions.map(transition => transition.finished))
    expect(router.currentRoute.value.path).toBe('/')
  } finally {
    unsubscribe()
  }
})
