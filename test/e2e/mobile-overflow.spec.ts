import { expect, test } from './test-utils'

for (const path of ['/translation-status', '/publishing', '/settings', '/package/requests']) {
  test(`${path} fits a narrow phone`, async ({ page, goto }) => {
    await page.route('**/lunaria/status.json', () => {})
    await page.setViewportSize({ width: 320, height: 640 })
    await goto(path, { waitUntil: 'hydration' })
    const widths = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth,
      main: document.querySelector('main')?.getBoundingClientRect().right ?? Infinity,
    }))
    expect(widths.page).toBeLessThanOrEqual(widths.screen)
    expect(widths.main).toBeLessThanOrEqual(widths.screen)
  })
}

test('a long translated title fits a narrow phone', async ({ page, goto }) => {
  await page.addInitScript(() => {
    localStorage.setItem('npmx-settings', JSON.stringify({ selectedLocale: 'nb-NO' }))
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await goto('/translation-status', { waitUntil: 'hydration' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('oversettelsesstatus')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true)
})
