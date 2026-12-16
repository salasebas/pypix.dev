import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi, beforeEach } from 'vitest'

const { mockUseProfileLikes } = vi.hoisted(() => ({
  mockUseProfileLikes: vi.fn(),
}))

mockNuxtImport('useProfileLikes', () => mockUseProfileLikes)

import ProfilePage from '~/pages/profile/[identity]/index.vue'

registerEndpoint('/api/social/profile/test-handle', () => ({
  displayName: 'Test User',
  description: '',
  website: '',
  handle: 'test-handle',
  recordExists: false,
}))

describe('Profile invite section', () => {
  beforeEach(() => {
    mockUseProfileLikes.mockReset()
  })

  it('does not show invite section while likes are loading', async () => {
    mockUseProfileLikes.mockReturnValue({
      data: ref({ records: [] }),
      status: ref('pending'),
    })

    const wrapper = await mountSuspended(ProfilePage, {
      route: '/profile/test-handle',
    })

    expect(wrapper.text()).not.toContain("It doesn't look like they're using pypix yet")
  })

  it('shows invite section for an empty public profile', async () => {
    const session = vi.fn(() => null)
    registerEndpoint('/api/auth/session', session)
    mockUseProfileLikes.mockReturnValue({
      data: ref({ records: [] }),
      status: ref('success'),
    })

    const wrapper = await mountSuspended(ProfilePage, {
      route: '/profile/test-handle',
    })

    expect(session).not.toHaveBeenCalled()
    expect(wrapper.find('form, button').exists()).toBe(false)
    expect(wrapper.text()).toContain("It doesn't look like they're using pypix yet")
  })
})
