import type { VueWrapper } from '@vue/test-utils'

/** Opens the select with this accessible name or selector and picks the option with this label. */
export async function chooseOption(component: VueWrapper, selector: string, label: string) {
  await component.get(selector).trigger('click')
  const option = component.findAll('[role="option"]').find(item => item.text() === label)
  if (!option) throw new Error(`No option labelled ${label}`)
  await option.trigger('click')
}
