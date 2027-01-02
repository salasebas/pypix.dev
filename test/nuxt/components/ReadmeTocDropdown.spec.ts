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

it('keeps the item the reader moved to while the menu was still opening', async () => {
  const component = await mountSuspended(ReadmeTocDropdown, {
    props: { toc, activeId: 'license' },
    attachTo: document.body,
  })
  component.get('button').element.focus()
  await userEvent.keyboard('{Enter}')
  const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
  await vi.waitFor(() => expect(items()).toHaveLength(3))
  items()[1]!.focus()
  component.getComponent({ name: 'MenuBase' }).vm.$emit('opened')
  await nextTick()
  expect(document.activeElement).toBe(items()[1])
  component.unmount()
})
