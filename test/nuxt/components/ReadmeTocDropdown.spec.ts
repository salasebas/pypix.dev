import { expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { userEvent } from 'vitest/browser'
import { ReadmeTocDropdown } from '#components'

const toc = ['install', 'usage', 'license'].map(id => ({ id, text: id, depth: 2 }))

it.each([
  ['license', 'license'],
  [null, 'install'],
])('with %s as the current section, the keyboard starts on %s', async (activeId, expected) => {
  const component = await mountSuspended(ReadmeTocDropdown, {
    props: { toc, activeId },
    attachTo: document.body,
  })
  component.get('button').element.focus()
  await userEvent.keyboard('{Enter}')
  await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe(expected))
  component.unmount()
})
