import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SelectField from '~/components/Select/Field.vue'

const items = [
  { label: 'Option 1', value: 'option1' },
  { label: 'Option 2', value: 'option2' },
]

describe('SelectField', () => {
  it('names the button with its label', async () => {
    const component = await mountSuspended(SelectField, {
      props: { id: 'my-select', items, label: 'Choose one', modelValue: 'option1' },
    })
    expect(component.get('label').attributes('for')).toBe('my-select')
    expect(component.get('[role="combobox"]').attributes('id')).toBe('my-select')
  })

  it('hides the label visually but keeps it for screen readers', async () => {
    const component = await mountSuspended(SelectField, {
      props: { id: 'select', items, label: 'Hidden', hiddenLabel: true },
    })
    expect(component.get('label').classes()).toContain('sr-only')
  })
})
