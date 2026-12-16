import { loadNuxtConfig } from 'nuxt/kit'
import { describe, expect, it } from 'vitest'

const { routeRules } = await loadNuxtConfig({})

describe('routeRules', () => {
  it('prerenders the search shell', () => {
    expect(routeRules?.['/search']).toMatchObject({ prerender: true })
  })
  it('sets a one-day ISR lifetime on the PyPI endpoints', () => {
    for (const route of ['package', 'version', 'timeline', 'file', 'files']) {
      expect(routeRules?.['/api/pypi/' + route + '/**']).toMatchObject({ isr: 86400 })
    }
  })
})
