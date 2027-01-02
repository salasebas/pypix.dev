import { expect, test } from './test-utils'
import { chooseOption } from './helpers/select'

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
    await expect(first).toHaveText('2.32.5')
    await first.focus()
    await chooseOption(first, '2.31.0')
    await expect(first).toBeFocused()
    await expect(page).toHaveURL(
      url =>
        url.searchParams.get('packages') === `requests@2.31.0,${second}` &&
        url.searchParams.get('facets') === 'engines',
    )
    await page.reload()
    await expect(first).toHaveText('2.31.0')
    await expect(page.getByRole('button', { name: `Remove ${second}` })).toBeVisible()
    await expect(
      page.getByText('Python >=3.7', { exact: true }).filter({ visible: true }),
    ).toBeVisible()
    await page.goBack()
    await expect(first).toHaveText('2.32.5')
    await page.goForward()
    await expect(first).toHaveText('2.31.0')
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

test('reopening the requirements at the end of the page keeps their button in place', async ({
  page,
  goto,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/pypi/package/**', route => {
    const url = new URL(route.request().url())
    const version = url.searchParams.get('version')
    return route.fulfill({
      json: {
        name: url.pathname.split('/').at(-1),
        requestedVersion: { version, engines: { python: '>=3.8' } },
        time: {},
        versions: { [version!]: { version } },
        pypi: {
          extras: ['socks'],
          requirements: Array.from({ length: 12 }, (_, index) => ({
            name: `demo-${index}`,
            raw: `demo-${index}>=1`,
            optional: false,
          })),
          advisories: [],
        },
      },
    })
  })
  await goto('/compare?packages=requests@2.32.5,flask@3.0.0', { waitUntil: 'hydration' })
  const toggle = page.getByRole('button', { name: 'Release requirements' })
  const requirements = page.getByText('Declared extras').first()
  const disclosure = page.locator('.disclosure').filter({ has: toggle })
  const panelSettles = () =>
    expect
      .poll(() => disclosure.evaluate(element => element.getAnimations({ subtree: true }).length))
      .toBe(0)
  await toggle.click()
  await expect(requirements).toBeVisible()
  await panelSettles()
  await page.evaluate(() =>
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
  )
  await toggle.click()
  await expect(requirements).toBeHidden()
  const before = await toggle.boundingBox()
  await toggle.click()
  await expect(requirements).toBeVisible()
  await panelSettles()
  expect((await toggle.boundingBox())?.y).toBeCloseTo(before!.y, 0)
})
