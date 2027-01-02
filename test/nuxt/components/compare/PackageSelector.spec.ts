import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PackageSelector from '~/components/Compare/PackageSelector.vue'
import { chooseOption } from '~~/test/nuxt/helpers/select'

describe('PackageSelector', () => {
  beforeEach(() => {
    vi.stubGlobal('$fetch', async (url: string) => {
      if (url !== '/api/pypi/names') throw new Error(`Unexpected request: ${url}`)
      return { names: ['lodash', 'underscore'], total: 2 }
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('selected packages display', () => {
    it('changes only the chosen release and labels prereleases, yanks and unavailable pins', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['requests@2.32.5', 'requests@missing'],
          histories: new Map([
            [
              'requests',
              [
                { version: '2.32.5' },
                { version: '3.0rc1' },
                { version: '2.32.0', deprecated: 'Broken build' },
              ],
            ],
          ]),
        },
      })
      const second = '[aria-label="Version for requests, column 2"]'
      expect(component.get(second).text()).toBe('missing · Unavailable')
      await component.get(second).trigger('click')
      expect(component.findAll('[role="option"]').map(option => option.text())).toContain(
        '2.32.0 · Yanked',
      )
      await component.get(second).trigger('click')
      await chooseOption(component, second, '3.0rc1 · Prerelease')
      expect(component.emitted('update:modelValue')?.[0]?.[0]).toEqual([
        'requests@2.32.5',
        'requests@3.0rc1',
      ])
    })

    it('adds a second release by keyboard while keeping the baseline last', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['requests', '__no_dependency__'],
          histories: new Map([['requests', [{ version: '2.32.4' }]]]),
        },
      })
      const input = component.get('input')
      await input.setValue('requests')
      await input.trigger('keydown', { key: 'ArrowDown' })
      await input.trigger('keydown', { key: 'Enter' })
      expect(component.emitted('update:modelValue')?.[0]?.[0]).toEqual([
        'requests',
        'requests@2.32.4',
        '__no_dependency__',
      ])
    })

    it('renders selected packages as chips', async () => {
      const packages = ref(['lodash', 'underscore'])
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: packages.value,
        },
      })

      expect(component.text()).toContain('lodash')
      expect(component.text()).toContain('underscore')
    })

    it('renders package names as links', async () => {
      const packages = ref(['lodash'])
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: packages.value,
        },
      })

      const link = component.find('a[href="/package/lodash"]')
      expect(link.exists()).toBe(true)
    })

    it('renders remove button for each package', async () => {
      const packages = ref(['lodash', 'underscore'])
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: packages.value,
        },
      })

      const removeButtons = component
        .findAll('button')
        .filter(b => b.find('.i-lucide\\:x').exists())
      expect(removeButtons.length).toBe(2)
    })

    it('emits update when remove button is clicked', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['lodash', 'underscore'],
        },
      })

      const removeButton = component.findAll('button').find(b => b.find('.i-lucide\\:x').exists())
      await removeButton!.trigger('click')

      const emitted = component.emitted('update:modelValue')
      expect(emitted).toBeTruthy()
      expect(emitted![0]![0]).toEqual(['underscore'])
    })
  })

  it('removes the chosen release of a grouped project and focuses the next control', async () => {
    const component = await mountSuspended(PackageSelector, {
      attachTo: document.body,
      props: {
        'modelValue': ['requests@2.32.0', 'httpx@0.28.1', 'requests@2.32.5'],
        'onUpdate:modelValue': (modelValue: string[]) => component.setProps({ modelValue }),
      },
    })
    expect(component.find('a[href="/package/requests"]').exists()).toBe(true)
    await component.get('button[aria-label="Remove requests@2.32.0"]').trigger('click')
    expect(component.props('modelValue')).toEqual(['httpx@0.28.1', 'requests@2.32.5'])
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove requests@2.32.5'),
    )
    expect(component.find('a[href="/package/requests/v/2.32.5"]').exists()).toBe(true)
    component.unmount()
  })

  describe('search input', () => {
    it('renders search input when under max packages', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['lodash'],
          max: 4,
        },
      })

      expect(component.find('input[type="text"]').exists()).toBe(true)
    })

    it('hides search input when at max packages', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['a', 'b', 'c', 'd'],
          max: 4,
        },
      })

      expect(component.find('input[type="text"]').exists()).toBe(false)
    })

    it('shows different placeholder for first vs additional packages', async () => {
      // Empty state
      let component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: [],
        },
      })
      let input = component.find('input')
      expect(input.attributes('placeholder')).toBeTruthy()

      // With packages
      component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['lodash'],
        },
      })
      input = component.find('input')
      expect(input.attributes('placeholder')).toBeTruthy()
    })
  })

  describe('adding packages', () => {
    it('adds the matching package and clears the input when Enter precedes results', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: [],
        },
      })

      const input = component.find('input')
      await input.setValue('lodash')
      await input.trigger('keydown', { key: 'Enter' })

      await vi.waitFor(() =>
        expect(component.emitted('update:modelValue')?.[0]?.[0]).toEqual(['lodash']),
      )
      expect((input.element as HTMLInputElement).value).toBe('')
    })

    it('adds "no dep" entry on Enter key', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: [],
        },
      })

      const input = component.find('input')
      await input.setValue('no dep')
      await input.trigger('keydown', { key: 'Enter' })

      const emitted = component.emitted('update:modelValue')
      expect(emitted).toBeTruthy()
      expect(emitted![0]![0]).toEqual(['__no_dependency__'])
    })

    it('does not add duplicate packages', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['lodash'],
        },
      })

      vi.useFakeTimers()
      const input = component.find('input')
      await input.setValue('lodash')
      await input.trigger('keydown', { key: 'Enter' })

      await vi.advanceTimersByTimeAsync(350)
      const emitted = component.emitted('update:modelValue')
      expect(emitted).toBeFalsy()
    })

    it('respects max packages limit', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
          max: 10,
        },
      })

      // Input should not be visible
      expect(component.find('input').exists()).toBe(false)
    })
  })

  describe('hint text', () => {
    it('shows packages selected count', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['lodash', 'underscore'],
          max: 10,
        },
      })

      expect(component.text()).toContain('2')
      expect(component.text()).toContain('10')
    })

    it('shows add hint when less than 2 packages', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: ['lodash'],
          max: 10,
        },
      })

      // Should have hint about adding more
      expect(component.text().toLowerCase()).toContain('add')
    })
  })

  describe('max prop', () => {
    it('defaults to 10 when not provided', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: [],
        },
      })

      // Should show max of 10 in hint
      expect(component.text()).toContain('10')
    })

    it('uses provided max value', async () => {
      const component = await mountSuspended(PackageSelector, {
        props: {
          modelValue: [],
          max: 3,
        },
      })

      expect(component.text()).toContain('3')
    })
  })
})
