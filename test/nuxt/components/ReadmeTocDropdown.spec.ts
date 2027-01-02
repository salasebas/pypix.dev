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

it('keeps the item the reader moves to while the menu is still opening', async () => {
  const component = await mountSuspended(ReadmeTocDropdown, {
    props: { toc, activeId: 'license' },
    attachTo: document.body,
  })
  component.get('button').element.focus()
  await userEvent.keyboard('{ArrowUp}')
  await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('license'))
  await userEvent.keyboard('{Home}')
  await Promise.all(document.getAnimations().map(animation => animation.finished))
  await new Promise(resolve => setTimeout(resolve, 200))
  expect(document.activeElement?.textContent?.trim()).toBe('install')
  component.unmount()
})

it('scrolls to the current section of a long outline when opened with the pointer', async () => {
  const long = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, text: `s${i}`, depth: 2 }))
  const component = await mountSuspended(ReadmeTocDropdown, {
    props: { toc: long, activeId: 's55' },
    attachTo: document.body,
  })
  await userEvent.click(component.get('button').element)
  await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('s55'))
  const item = document.activeElement!.getBoundingClientRect()
  const menu = document.querySelector('[role="menu"]')!.getBoundingClientRect()
  expect(item.top).toBeGreaterThanOrEqual(menu.top)
  expect(item.bottom).toBeLessThanOrEqual(menu.bottom)
  expect(window.scrollY).toBe(0)
  component.unmount()
})
