import { expect, test } from './test-utils'

for (const second of ['requests@2.32.4', 'httpx@0.28.1']) {
  test(`preserves requests@2.32.5 and ${second} through reload and history`, async ({
    page,
    goto,
  }) => {
    await page.route('**/api/pypi/package/**', async route => {
      const url = new URL(route.request().url())
      const name = url.pathname.split('/').at(-1)
      const version = url.searchParams.get('version')
      const versions = name === 'httpx' ? ['0.28.1'] : ['2.32.5', '2.32.4', '2.31.0']
      await route.fulfill({
        json: {
          name,
          requestedVersion: {
            version,
            engines: { python: version === '2.31.0' ? '>=3.7' : '>=3.8' },
          },
          time: {},
          versions: Object.fromEntries(versions.map(value => [value, { version: value }])),
        },
      })
    })

    const initial = `requests@2.32.5,${second}`
    await goto(`/compare?packages=${initial}&facets=engines`, { waitUntil: 'hydration' })
    const first = page.getByRole('combobox', { name: 'Version for requests, column 1' })
    await expect(first).toHaveValue('2.32.5')
    await first.focus()
    await first.selectOption('2.31.0')
    await expect(first).toBeFocused()
    await expect(page).toHaveURL(
      url =>
        url.searchParams.get('packages') === `requests@2.31.0,${second}` &&
        url.searchParams.get('facets') === 'engines',
    )
    await page.reload()
    await expect(first).toHaveValue('2.31.0')
    await expect(page.getByRole('button', { name: `Remove ${second}` })).toBeVisible()
    await expect(
      page.getByText('Python >=3.7', { exact: true }).filter({ visible: true }),
    ).toBeVisible()
    await page.goBack()
    await expect(first).toHaveValue('2.32.5')
    await page.goForward()
    await expect(first).toHaveValue('2.31.0')
    await page.getByRole('button', { name: 'Remove requests@2.31.0' }).press('Enter')
    await expect(page).toHaveURL(url => url.searchParams.get('packages') === second)
    await expect(page.getByRole('button', { name: `Remove ${second}` })).toBeFocused()
  })
}

test('adds a pinned release by keyboard with global shortcuts disabled', async ({ page, goto }) => {
  await page.addInitScript(() => {
    localStorage.setItem('npmx-settings', JSON.stringify({ keyboardShortcuts: false }))
  })
  await goto('/compare', { waitUntil: 'hydration' })
  const input = page.getByRole('combobox', { name: 'Search for packages' })
  await input.fill('requests@2.32.5')
  await input.press('ArrowDown')
  await expect(page.getByRole('option', { name: 'requests@2.32.5' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await input.press('Enter')
  await expect(page).toHaveURL(url => url.searchParams.get('packages') === 'requests@2.32.5')
})

test('keeps both chart labels when the second release arrives late on mobile', async ({
  page,
  goto,
}) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 360, height: 800 })
  const second = Promise.withResolvers<void>()
  await page.route('**/api/pypi/package/requests?*', async route => {
    const version = new URL(route.request().url()).searchParams.get('version')
    if (version === '2.32.4') await second.promise
    await route.fulfill({
      json: {
        name: 'requests',
        requestedVersion: { version },
        versions: {},
        time: {},
        pypi: {
          extras: [],
          advisories: [],
          distributionFilename: 'requests-' + version + '.tar.gz',
          distributionSize: version === '2.32.4' ? 135258 : 134517,
        },
      },
    })
  })
  await goto('/compare?packages=requests@2.32.5,requests@2.32.4&view=charts&facets=packageSize', {
    waitUntil: 'hydration',
  })
  const charts = page.getByRole('tabpanel')
  await expect(charts).toContainText('134.5 kB')
  second.resolve()
  await expect(charts).toContainText('135.3 kB')
  await expect(charts).toContainText('requests@2.32.5')
  await expect(charts).toContainText('requests@2.32.4')
  expect(errors).toEqual([])
})
