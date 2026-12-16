import type { VueWrapper } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Likes from '~/components/Package/Likes.vue'

describe('PackageLikes', () => {
  let wrapper: VueWrapper | undefined

  afterEach(() => {
    wrapper?.unmount()
  })

  it('renders the top liked badge with rank and leaderboard link', async () => {
    registerEndpoint('/api/social/likes/vue', () => ({
      totalLikes: 42,
      topLikedRank: 3,
    }))

    wrapper = await mountSuspended(Likes, {
      props: { packageName: 'vue' },
      attachTo: document.body,
    })

    // Likes fetches client-side (`server: false`), so the mounted component needs
    // to wait for the post-mount request to resolve before asserting on fetched UI.
    await vi.waitFor(() => {
      expect(wrapper?.text()).toContain('42')
      expect(wrapper?.find('[data-testid="top-liked-badge"]').exists()).toBe(true)
    })

    expect(wrapper.find('button').exists()).toBe(false)
    const badge = wrapper.find('[data-testid="top-liked-badge"]')
    expect(badge.text()).toContain('#3')
    expect(badge.attributes('href')).toBe('/leaderboard/likes')
    expect(badge.attributes('aria-label')).toBe(
      'View likes leaderboard. This package is ranked #3.',
    )
  })

  it('does not render the top liked badge when rank is unavailable', async () => {
    registerEndpoint('/api/social/likes/react', () => ({
      totalLikes: 42,
      topLikedRank: null,
    }))

    wrapper = await mountSuspended(Likes, {
      props: { packageName: 'react' },
      attachTo: document.body,
    })

    await vi.waitFor(() => {
      expect(wrapper?.text()).toContain('42')
    })

    expect(wrapper.find('[data-testid="top-liked-badge"]').exists()).toBe(false)
  })

  it('does not request likes when the package name is empty', async () => {
    wrapper = await mountSuspended(Likes, {
      props: { packageName: '' },
      attachTo: document.body,
    })

    expect(wrapper.find('[data-testid="top-liked-badge"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })
})
