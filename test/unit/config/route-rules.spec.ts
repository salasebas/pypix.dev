import { loadNuxtConfig } from 'nuxt/kit'
import { describe, expect, it } from 'vitest'

const { routeRules } = await loadNuxtConfig({})

describe('routeRules', () => {
  it('prerenders the search shell', () => {
    expect(routeRules?.['/search']).toMatchObject({ prerender: true })
  })
  it('keeps version, timeline pagination and distribution preferences separate in ISR', () => {
    for (const [route, keys] of Object.entries({
      package: ['version', 'history'],
      version: ['version'],
      timeline: ['offset', 'limit'],
      file: ['filePreference'],
      files: ['filePreference'],
    })) {
      expect(routeRules?.['/api/pypi/' + route + '/**']).toMatchObject({
        isr: { passQuery: true, allowQuery: keys },
      })
    }
  })
})
