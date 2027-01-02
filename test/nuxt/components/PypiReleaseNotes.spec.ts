import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PypiReleaseNotes from '~/components/PypiReleaseNotes.vue'

const notes = vi.fn()
let run = 0

function mountNotes() {
  const name = `demo-${run}`
  registerEndpoint(`/api/pypi/release-notes/${name}/v/1.0`, notes)
  return mountSuspended(PypiReleaseNotes, {
    props: {
      version: '1.0',
      pkg: {
        '_id': name,
        name,
        'dist-tags': {},
        'time': {},
        'versions': {},
        'requestedVersion': null,
      } as SlimPackument,
    },
  })
}

describe('PypiReleaseNotes', () => {
  beforeEach(() => {
    run += 1
    notes.mockReset()
    clearNuxtData()
  })

  it('requests the notes only when the section opens', async () => {
    notes.mockReturnValue({
      status: 'matched',
      provider: 'github',
      tag: 'v1.0',
      url: 'https://github.com/acme/demo/releases/tag/v1.0',
      markdown: '**Fixes**',
      html: '<p><strong>Fixes</strong></p>',
    })
    const component = await mountNotes()
    await flushPromises()
    expect(notes).not.toHaveBeenCalled()

    await component.get('button[aria-expanded]').trigger('click')
    await vi.waitFor(() => expect(component.find('article strong').text()).toBe('Fixes'))
    expect(component.find('button[aria-label="Copy release notes"]').exists()).toBe(true)
    await component.get('button[aria-expanded]').trigger('click')
    await component.get('button[aria-expanded]').trigger('click')
    expect(notes).toHaveBeenCalledTimes(1)
  })

  it('names the latest release separately when no release matches', async () => {
    notes.mockReturnValue({
      status: 'unmatched',
      provider: 'codeberg',
      latest: { tag: 'v2.0', url: 'https://codeberg.org/acme/demo/releases/tag/v2.0' },
    })
    const component = await mountNotes()
    await component.get('button[aria-expanded]').trigger('click')
    await vi.waitFor(() =>
      expect(component.text()).toContain('No release on Codeberg matches version 1.0.'),
    )
    expect(component.text()).toMatch(/Latest release:\s*v2\.0/)
    expect(component.find('article').exists()).toBe(false)
  })

  it('offers a retry after a failure', async () => {
    notes.mockImplementationOnce(() => {
      throw createError({ statusCode: 503 })
    })
    notes.mockReturnValue({ status: 'unsupported' })
    const component = await mountNotes()
    await component.get('button[aria-expanded]').trigger('click')
    await vi.waitFor(() => expect(component.find('[role="alert"]').exists()).toBe(true))

    await component.get('[role="alert"] button').trigger('click')
    await vi.waitFor(() =>
      expect(component.text()).toContain('PyPix can’t load release notes for this project.'),
    )
  })
})
