import { expect, test } from './test-utils'

test('a slow download count does not block the selected release or load charts', async ({
  page,
  goto,
  hydrationErrors,
}) => {
  const requests: string[] = []
  const recent = Promise.withResolvers<void>()
  await page.route('**/api/pypi/stats/**', async route => {
    const path = new URL(route.request().url()).pathname
    requests.push(path)
    if (path !== '/api/pypi/stats/requests/recent') return route.fulfill({ status: 503 })
    await recent.promise
    await route.fulfill({
      json: {
        series: 'recent',
        refreshedAt: Date.now(),
        stale: false,
        data: { last_day: 50088073, last_week: 323369296, last_month: 1491467687 },
      },
    })
  })

  await goto('/package/requests/v/2.32.5', { waitUntil: 'hydration' })
  await expect.poll(() => requests).toEqual(['/api/pypi/stats/requests/recent'])
  const versions = page.getByRole('button', { name: /^2\.32\.5/ })
  await versions.click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  recent.resolve()
  await expect(page.getByText('50,088,073', { exact: true })).toBeVisible()
  expect(requests).toEqual(['/api/pypi/stats/requests/recent'])
  expect(hydrationErrors).toEqual([])
})

test('daily counts keep gaps distinct from zero when another breakdown fails', async ({
  page,
  goto,
}) => {
  const series: string[] = []
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
  await page.route('**/api/pypi/stats/**', async route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    series.push(name)
    if (name !== 'overall') return route.fulfill({ status: 503 })
    await route.fulfill({
      json: {
        series: 'overall',
        refreshedAt: Date.now() - 86_400_000,
        stale: true,
        data: [
          { category: 'without_mirrors', date: yesterday, downloads: 0 },
          { category: 'with_mirrors', date: yesterday, downloads: 17 },
        ],
      },
    })
  })
  await goto('/package/requests', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await downloads.locator('summary').press('Enter')
  await downloads.getByRole('combobox', { name: 'Period' }).selectOption('7')
  await expect(downloads).toContainText('Showing cached data')
  await expect(downloads).toContainText('Data available for 1 of 7 days')
  await downloads.getByRole('button', { name: 'Daily counts' }).press('Enter')
  const table = downloads.getByRole('table')
  await expect(table.getByText('Missing data')).toHaveCount(6)
  await expect(table.getByText('0', { exact: true })).toBeVisible()
  await downloads.getByRole('checkbox', { name: 'Include known mirrors' }).check()
  await expect(table.getByText('17', { exact: true })).toBeVisible()
  expect(series.toSorted()).toEqual(['overall', 'python_major', 'python_minor', 'recent', 'system'])
})

test('opening trends before hydration still loads the selected breakdown', async ({ page }) => {
  const scripts = Promise.withResolvers<void>()
  await page.route('**/_nuxt/**', async route => {
    if (route.request().resourceType() === 'script') await scripts.promise
    await route.continue()
  })
  await page.route('**/api/pypi/stats/**', route => route.fulfill({ status: 503 }))
  await page.goto('/package/requests', { waitUntil: 'commit' })
  const downloads = page.locator('#downloads')
  await downloads.locator('summary').click()
  await expect(downloads.locator('details')).toHaveJSProperty('open', true)
  scripts.resolve()
  await expect(downloads.getByRole('combobox', { name: 'Breakdown' })).toBeVisible()
})
