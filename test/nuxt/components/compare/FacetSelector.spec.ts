import { CATEGORY_ORDER, FACET_INFO } from '#shared/types/comparison'
import FacetSelector from '~/components/Compare/FacetSelector.vue'
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { ref } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'

const facetsQuery = ref('')
mockNuxtImport('useRouteQuery', () => () => facetsQuery)

describe('FacetSelector', () => {
  beforeEach(() => {
    facetsQuery.value = 'packageSize,license'
  })

  it('renders each category with all and none actions', async () => {
    const component = await mountSuspended(FacetSelector)

    for (const category of CATEGORY_ORDER) {
      expect(component.get(`#facet-category-label-${category}`).text().toLowerCase()).toContain(
        category,
      )
      const actions = component.findAll(`button[data-facet-category="${category}"]`)
      expect(actions.map(action => action.text())).toEqual(['all', 'none'])
    }
  })

  it('only shows supported metrics, even when the URL includes unsupported metrics', async () => {
    facetsQuery.value = 'installSize,downloads,deprecated,types,moduleFormat,license'
    const component = await mountSuspended(FacetSelector)

    const buttons = component.findAll('button[role="checkbox"]')
    expect(buttons.map(button => button.attributes('aria-label'))).toEqual([
      'Distribution Size',
      'Direct Deps',
      'Total Deps',
      'Likes',
      'Published',
      'GitHub Stars',
      'GitHub Issues',
      'Created At',
      'Extras',
      'Requires Python',
      'License',
      'Advisories',
    ])
    expect(
      buttons
        .filter(button => button.attributes('aria-checked') === 'true')
        .map(button => button.text()),
    ).toEqual(['License'])
  })

  it('updates the checkbox, icon and query when toggling a metric', async () => {
    const component = await mountSuspended(FacetSelector)
    const button = component.get('button[aria-label="Distribution Size"]')

    expect(button.attributes('aria-checked')).toBe('true')
    expect(button.find('.i-lucide\\:check').exists()).toBe(true)

    await button.trigger('click')

    expect(button.attributes('aria-checked')).toBe('false')
    expect(button.find('.i-lucide\\:plus').exists()).toBe(true)
    expect(facetsQuery.value).toBe('license')
  })

  it('keeps coming soon metrics visible, disabled and out of category selection', async () => {
    const dependencies = FACET_INFO.dependencies
    FACET_INFO.dependencies = { ...dependencies, comingSoon: true }
    onTestFinished(() => {
      FACET_INFO.dependencies = dependencies
    })

    facetsQuery.value = 'packageSize,totalDependencies,license'
    const component = await mountSuspended(FacetSelector)
    const button = component.get('button[aria-label="Direct Deps"]')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.text()).toContain('Coming soon')
    expect(button.find('.i-lucide\\:check, .i-lucide\\:plus').exists()).toBe(false)

    await button.trigger('click')
    expect(facetsQuery.value).toBe('packageSize,totalDependencies,license')
    expect(
      component
        .get('[data-facet-category="performance"][data-facet-category-action="all"]')
        .attributes('aria-disabled'),
    ).toBe('true')
  })

  it('selects and clears only supported metrics in a category', async () => {
    facetsQuery.value = 'license,installSize'
    const component = await mountSuspended(FacetSelector)
    const all = component.get(
      '[data-facet-category="performance"][data-facet-category-action="all"]',
    )
    const none = component.get(
      '[data-facet-category="performance"][data-facet-category-action="none"]',
    )

    expect(none.attributes('aria-disabled')).toBe('true')
    await none.trigger('click')
    expect(facetsQuery.value).toBe('license,installSize')

    await all.trigger('click')
    expect(facetsQuery.value).toBe('license,packageSize,dependencies,totalDependencies')
    expect(all.attributes('aria-disabled')).toBe('true')
    await all.trigger('click')
    expect(facetsQuery.value).toBe('license,packageSize,dependencies,totalDependencies')

    await none.trigger('click')
    expect(facetsQuery.value).toBe('license')
    expect(none.attributes('aria-disabled')).toBe('true')
  })
})
