import { expect, test } from './test-utils'

test('keys used inside a select do not trigger page shortcuts', async ({ page, goto }) => {
  await goto('/about', { waitUntil: 'hydration' })
  await goto('/settings', { waitUntil: 'hydration' })
  const installer = page.getByRole('combobox', { name: 'Python installer' })

  await installer.press('Enter')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toBeHidden()
  await expect(installer).toBeFocused()
  await expect(page).toHaveURL(/\/settings$/)

  await installer.press('Enter')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.keyboard.press('c')
  await page.keyboard.press('Enter')
  await expect(installer).toHaveText('Conda')
  await expect(page).toHaveURL(/\/settings$/)

  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/about$/)
})

test('a long version list keeps its footer on a short screen', async ({ page, goto }) => {
  await page.route('**/api/pypi/package/requests?history=all', route => {
    const versions = Array.from({ length: 60 }, (_, index) => `2.32.${index}`)
    return route.fulfill({
      json: {
        'name': 'requests',
        'dist-tags': { latest: '2.32.59' },
        'time': {},
        'versions': Object.fromEntries(versions.map(version => [version, { version }])),
      },
    })
  })
  await page.setViewportSize({ width: 1000, height: 420 })
  await goto('/package/requests', { waitUntil: 'hydration' })
  await page.getByTestId('version-selector-button').click()
  await page.getByRole('listbox').getByRole('button', { name: 'Expand' }).first().click()
  await expect(page.getByRole('option')).toHaveCount(60)
  await expect(page.getByRole('link', { name: /^View all \d+ versions$/ })).toBeInViewport({
    ratio: 1,
  })
})
