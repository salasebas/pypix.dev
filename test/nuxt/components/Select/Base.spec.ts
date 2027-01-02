import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { userEvent } from 'vitest/browser'
import SelectBase from '~/components/Select/Base.vue'

const items = [
  { value: '', label: 'Latest' },
  { value: 'wheel', label: 'Wheels' },
  { value: 'yanked', label: 'Yanked', disabled: true },
  { value: 'sdist', label: 'Source' },
]

describe('SelectBase', () => {
  let component: VueWrapper<unknown>
  const mount = async (props: { modelValue?: string; disabled?: boolean }) => {
    component = await mountSuspended(SelectBase, {
      props: { items, ...props },
      attrs: { 'aria-label': 'Files' },
      attachTo: document.body,
    })
    return component.get<HTMLButtonElement>('[role="combobox"]')
  }
  afterEach(() => component.unmount())

  it('shows the label of the current value and follows it', async () => {
    const trigger = await mount({ modelValue: 'wheel' })
    expect(trigger.text()).toBe('Wheels')
    await component.setProps({ modelValue: 'sdist' })
    expect(trigger.text()).toBe('Source')
  })

  it('treats an empty string as a value', async () => {
    const trigger = await mount({ modelValue: '' })
    expect(trigger.text()).toBe('Latest')
  })

  it('opens a list and emits the option the user clicks', async () => {
    const trigger = await mount({ modelValue: 'wheel' })
    await userEvent.click(trigger.element)
    const options = component.findAll('[role="option"]')
    expect(options.map(option => option.text())).toEqual(['Latest', 'Wheels', 'Yanked', 'Source'])
    await userEvent.click(options[3]!.element)
    expect(component.emitted('update:modelValue')).toEqual([['sdist']])
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('skips disabled options from the keyboard', async () => {
    const trigger = await mount({ modelValue: 'wheel' })
    trigger.element.focus()
    await userEvent.keyboard('{Enter}{ArrowDown}{Enter}')
    expect(component.emitted('update:modelValue')).toEqual([['sdist']])
  })

  it('does not open while disabled', async () => {
    const trigger = await mount({ modelValue: 'wheel', disabled: true })
    expect(trigger.element.disabled).toBe(true)
  })
})
