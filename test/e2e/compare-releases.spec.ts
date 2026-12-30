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
