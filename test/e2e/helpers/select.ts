import type { Locator } from '@playwright/test'

/** Opens a select and picks the option with this exact label. */
export async function chooseOption(select: Locator, label: string) {
  await select.click()
  await select.page().getByRole('option', { name: label, exact: true }).click()
}
