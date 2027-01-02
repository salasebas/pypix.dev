import { expect, test } from './test-utils'

function yesterday() {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
}

test('the overview loads only the summary and links to the statistics of the release', async ({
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
  const versions = page.getByRole('button', { name: /^2\.32\.5/ })
  await versions.click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  recent.resolve()
  await expect(page.getByText('50,088,073', { exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(requests).toEqual(['/api/pypi/stats/requests/recent'])
  await page.getByRole('link', { name: 'View download history and wheel coverage' }).click()
  await expect(page).toHaveURL(/\/package-stats\/requests\/v\/2\.32\.5$/)
  await expect(
    page.getByRole('heading', { name: 'Wheel coverage for requests 2.32.5' }),
  ).toBeVisible()
  expect(hydrationErrors).toEqual([])
})

test('a slow summary leaves the download history usable', async ({ page, goto }) => {
  const recent = Promise.withResolvers<void>()
  await page.route('**/api/pypi/stats/**', async route => {
    const series = new URL(route.request().url()).pathname.split('/').at(-1)
    if (series === 'recent') await recent.promise
    const data =
      series === 'recent'
        ? { last_day: 321, last_week: 4321, last_month: 54321 }
        : [{ category: 'without_mirrors', date: yesterday(), downloads: 321 }]
    await route.fulfill({ json: { series, refreshedAt: Date.now(), stale: false, data } })
  })
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await expect(downloads.getByRole('slider')).toBeVisible()
  await expect(downloads).not.toContainText('54,321')
  recent.resolve()
  await expect(downloads).toContainText('54,321')
})

test('a release without files says so instead of loading forever', async ({ page, goto }) => {
  await page.route('**/api/pypi/stats/**', route => route.fulfill({ status: 503 }))
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  await page.route(/\/api\/pypi\/package\/requests\?.*version=2\.32\.4/, async route => {
    const response = await route.fetch()
    await route.fulfill({ json: { ...(await response.json()), requestedVersion: null } })
  })
  await page.getByRole('button', { name: /^2\.32\.5/ }).click()
  await page.getByRole('button', { name: 'Expand' }).click()
  await page.getByRole('option', { name: '2.32.4', exact: true }).click()
  await expect(page.getByText('No files were published for this release.')).toBeVisible()
})

test('heatmap, chart and table distinguish missing days from zero and exclude mirrors', async ({
  page,
  goto,
}) => {
  await page.route('**/api/pypi/stats/**', async route => {
    if (!route.request().url().endsWith('/overall')) return route.fulfill({ status: 503 })
    await route.fulfill({
      json: {
        series: 'overall',
        refreshedAt: Date.now() - 86_400_000,
        stale: true,
        data: [
          { category: 'without_mirrors', date: yesterday(), downloads: 0 },
          { category: 'with_mirrors', date: yesterday(), downloads: 17 },
        ],
      },
    })
  })
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await page.evaluate(() => scrollTo({ top: 120, behavior: 'instant' }))
  await downloads.getByRole('button', { name: '7 days', exact: true }).click()
  await expect(page).toHaveURL(/\?days=7$/)
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0)
  await expect(downloads.getByText('From 1 to')).toHaveCount(0)
  await expect(downloads).toContainText('Showing cached data')
  await expect(downloads).toContainText('Data available for 1 of 7 days')
  const slider = downloads.getByRole('slider')
  await slider.press('ArrowUp')
  await expect(slider).toHaveAttribute('aria-valuetext', /· Incomplete day$/)
  await slider.press('ArrowUp')
  await expect(slider).toHaveAttribute('aria-valuetext', /· Missing data$/)
  await slider.press('ArrowDown')
  await slider.press('ArrowDown')
  await expect(slider).toHaveAttribute('aria-valuetext', /· 0 · Incomplete day$/)
  await downloads.getByRole('button', { name: 'Chart', exact: true }).click()
  await slider.press('Home')
  await expect(slider).toHaveAttribute('aria-valuetext', /Missing data/)
  await slider.press('End')
  await expect(slider).toHaveAttribute('aria-valuetext', /\b0\b/)
  await slider.press('Home')
  await slider.press('+')
  await slider.press('Escape')
  await expect(downloads.getByRole('heading', { level: 3 })).toContainText('Missing data')
  await expect(downloads).toContainText('Data available for 0 of 4 days')
  await downloads.getByRole('button', { name: 'Reset zoom' }).click()
  await downloads.getByRole('button', { name: 'Daily counts' }).press('Enter')
  await expect(slider).toBeHidden()
  const table = downloads.getByRole('table')
  await expect(table.getByText('Missing data')).toHaveCount(5)
  await expect(table.getByText('0 · Incomplete day', { exact: true })).toBeVisible()
  await expect(table.getByText('17', { exact: true })).toHaveCount(0)
  await downloads.getByRole('button', { name: 'Chart', exact: true }).click()
  await expect(table).toBeHidden()
  await expect(slider).toBeVisible()
  await expect(page).toHaveURL(/\?days=7$/)
})

test('pointing at a heatmap cell reads out that day', async ({ page, goto }) => {
  await page.route('**/api/pypi/stats/**', route => {
    const series = route.request().url().endsWith('/overall') ? 'overall' : undefined
    if (!series) return route.fulfill({ status: 503 })
    return route.fulfill({
      json: {
        series,
        refreshedAt: Date.now(),
        stale: false,
        data: Array.from({ length: 90 }, (_, i) => ({
          category: 'without_mirrors',
          date: new Date(Date.now() - (i + 1) * 86_400_000).toISOString().slice(0, 10),
          downloads: 1000 + i,
        })),
      },
    })
  })
  await goto('/package-stats/requests/v/2.32.5?days=90', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  const slider = downloads.getByRole('slider')
  await expect(slider).toBeVisible()
  const cells = downloads.locator('.cells .cell')
  await expect(cells).toHaveCount(90)
  for (const daysAgo of [90, 41, 1]) {
    const cell = (await cells.nth(90 - daysAgo).boundingBox())!
    await page.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2)
    const count = (999 + daysAgo).toLocaleString('en')
    await expect(slider).toHaveAttribute('aria-valuetext', new RegExp(`· ${count}$`))
    const readout = (await downloads.locator('output').boundingBox())!
    const center = cell.x + cell.width / 2
    expect(readout.y + readout.height).toBeLessThan(cell.y)
    expect(readout.x).toBeLessThan(center)
    expect(readout.x + readout.width).toBeGreaterThan(center)
  }

  const from = (await cells.nth(49).boundingBox())!
  const to = (await cells.nth(58).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(cells).toHaveCount(10)
  await downloads.getByRole('button', { name: 'Reset zoom' }).click()
  await expect(cells).toHaveCount(90)
})

test('wheel coverage and download statistics fail and recover independently', async ({
  page,
  goto,
}) => {
  let attempts = 0
  await page.route('**/api/pypi/stats/**', route => route.fulfill({ status: 503 }))
  await page.route('**/api/pypi/distributions/**', route =>
    attempts++
      ? route.fulfill({ json: [{ filename: 'requests-2.32.5.tar.gz', type: 'sdist' }] })
      : route.fulfill({ status: 503 }),
  )
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const wheels = page.locator('#wheels')
  await expect(wheels).toContainText('Couldn’t load data from PyPI.')
  await wheels.getByRole('button', { name: /retry/i }).click()
  await expect(wheels).toContainText('No wheels were published for this release.')
  await expect(wheels).toContainText('1 source distribution')
  await expect(page.locator('#downloads')).toContainText('Download data isn’t available right now.')
})

test('breakdowns load on demand and keep late responses separate', async ({ page, goto }) => {
  const calls: string[] = []
  const python = Promise.withResolvers<void>()
  await page.route('**/api/pypi/stats/**', async route => {
    const series = new URL(route.request().url()).pathname.split('/').at(-1)
    if (series !== 'system' && series !== 'python_minor') return route.fulfill({ status: 503 })
    calls.push(series)
    if (series === 'python_minor') await python.promise
    const data =
      series === 'system'
        ? [{ category: 'Linux', date: yesterday(), downloads: 631 }]
        : [
            { category: '3.12', date: yesterday(), downloads: 129 },
            { category: '3.10', date: yesterday(), downloads: 83 },
          ]
    await route.fulfill({ json: { series, refreshedAt: Date.now(), stale: false, data } })
  })

  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  const minor = downloads.getByRole('button', { name: 'Python minor', exact: true })
  await minor.click()
  await expect.poll(() => calls).toEqual(['python_minor'])
  await downloads.getByRole('button', { name: 'OS', exact: true }).click()
  await expect(downloads).toContainText('631 downloads')
  const response = page.waitForResponse('**/api/pypi/stats/requests/python_minor')
  python.resolve()
  await response
  await expect(downloads).toContainText('631 downloads')
  await minor.click()
  await downloads.getByRole('button', { name: /Python 3\.10/ }).click()
  await expect(downloads).toContainText('83 downloads')
  await downloads.getByRole('button', { name: 'Daily counts' }).click()
  await expect(downloads.getByRole('table').getByText('83', { exact: true })).toBeVisible()
  expect(calls).toEqual(['python_minor', 'system'])
})

test('retrying a failed trend keeps the project summary available', async ({ page, goto }) => {
  const calls: string[] = []
  await page.route('**/api/pypi/stats/**', route => {
    const series = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    calls.push(series)
    if (series === 'overall' && calls.filter(name => name === series).length === 1) {
      return route.fulfill({ status: 503 })
    }
    const data =
      series === 'recent'
        ? { last_day: 321, last_week: 4321, last_month: 54321 }
        : [{ category: 'without_mirrors', date: yesterday(), downloads: 321 }]
    return route.fulfill({ json: { series, refreshedAt: Date.now(), stale: false, data } })
  })
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await expect(downloads).toContainText('54,321')
  await downloads.getByRole('button', { name: /retry/i }).click()
  await expect(downloads.getByRole('slider')).toBeVisible()
  await expect(downloads).toContainText('54,321')
  expect(calls.toSorted()).toEqual(['overall', 'overall', 'recent'])
})

test.describe('chart tools', () => {
  test.beforeEach(async ({ page, goto }) => {
    await page.route('**/api/pypi/stats/**', route => {
      if (!route.request().url().endsWith('/overall')) return route.fulfill({ status: 503 })
      const data = Array.from({ length: 30 }, (_, index) => ({
        category: 'without_mirrors',
        date: new Date(Date.now() - (30 - index) * 86_400_000).toISOString().slice(0, 10),
        downloads: index + 1,
      }))
      return route.fulfill({
        json: { series: 'overall', refreshedAt: Date.now(), stale: false, data },
      })
    })
    await goto('/package-stats/requests/v/2.32.5?days=30', { waitUntil: 'hydration' })
    await page.getByRole('button', { name: 'Chart', exact: true }).click()
  })

  test('a dragged range survives the table switch and resets', async ({ page }) => {
    const downloads = page.locator('#downloads')
    const slider = downloads.getByRole('slider')
    await slider.scrollIntoViewIfNeeded()
    const box = (await slider.boundingBox())!
    const column = (index: number) => box.x + ((index + 0.5) / 30) * box.width
    const y = box.y + box.height / 2
    await page.mouse.move(column(10), y)
    await page.mouse.down()
    await page.mouse.move(column(14), y, { steps: 4 })
    await page.mouse.up()

    await expect(downloads).toContainText('65 downloads')
    await downloads.getByRole('button', { name: 'Daily counts' }).click()
    await expect(downloads.getByRole('rowheader')).toHaveCount(5)
    await downloads.getByRole('button', { name: 'Chart', exact: true }).click()
    await expect(downloads).toContainText('65 downloads')
    await downloads.getByRole('button', { name: 'Reset zoom' }).click()
    await expect(downloads).toContainText('465 downloads')
  })

  test('the keyboard zooms around the inspected day', async ({ page }) => {
    const downloads = page.locator('#downloads')
    const slider = downloads.getByRole('slider')
    await slider.press('Home')
    await slider.press('+')
    await expect(downloads).toContainText('120 downloads')
    await expect(slider).toHaveAttribute('aria-valuetext', /· 1$/)
    await slider.press('0')
    await expect(downloads).toContainText('465 downloads')
  })

  test('copying downloads the PNG when the clipboard is unavailable', async ({ page }) => {
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }),
    )
    const downloads = page.locator('#downloads')
    const download = page.waitForEvent('download')
    await downloads.getByRole('button', { name: 'Copy image' }).click()
    expect((await download).suggestedFilename()).toMatch(/^requests_.*_downloads\.png$/)
    await expect(downloads).toContainText('Downloaded it instead')
  })
})

test('a ClickPy outage leaves the other trends usable and release downloads recover on retry', async ({
  page,
  goto,
}) => {
  let isDown = true
  await page.route('**/api/pypi/stats/**', route => {
    const series = new URL(route.request().url()).pathname.split('/').at(-1)
    if (series === 'version' && isDown) return route.fulfill({ status: 503 })
    if (series === 'recent')
      return route.fulfill({
        json: {
          series,
          refreshedAt: Date.now(),
          stale: false,
          data: { last_day: 321, last_week: 4321, last_month: 54321 },
        },
      })
    const data =
      series === 'version'
        ? [
            { category: 'other', date: yesterday(), downloads: 900 },
            { category: '2.32.5', date: yesterday(), downloads: 77 },
          ]
        : [{ category: 'without_mirrors', date: yesterday(), downloads: 977 }]
    return route.fulfill({ json: { series, refreshedAt: Date.now(), stale: false, data } })
  })
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await downloads.getByRole('button', { name: 'Versions', exact: true }).click()
  const retry = downloads.locator('.trends').getByRole('button', { name: /retry/i })
  await expect(retry).toBeVisible()
  await expect(downloads).toContainText('54,321')
  await downloads.getByRole('button', { name: 'All', exact: true }).click()
  await expect(downloads).toContainText('977 downloads')
  await downloads.getByRole('button', { name: 'Versions', exact: true }).click()
  isDown = false
  await retry.click()
  await expect(downloads.getByRole('heading', { level: 3 })).toContainText('2.32.5')
  await downloads.getByRole('button', { name: /Other versions/ }).click()
  await expect(downloads.getByRole('heading', { level: 3 })).toContainText('900 downloads')
  await expect(downloads.getByRole('link', { name: 'ClickPy' })).toHaveAttribute(
    'href',
    'https://clickpy.clickhouse.com/dashboard/requests',
  )
})

test('a full outage shows one message and retry restores the summary and chart', async ({
  page,
  goto,
}) => {
  let isDown = true
  await page.route('**/api/pypi/stats/**', route => {
    if (isDown) return route.fulfill({ status: 503 })
    const series = new URL(route.request().url()).pathname.split('/').at(-1)
    const data =
      series === 'recent'
        ? { last_day: 321, last_week: 4321, last_month: 54321 }
        : [{ category: 'without_mirrors', date: yesterday(), downloads: 321 }]
    return route.fulfill({ json: { series, refreshedAt: Date.now(), stale: false, data } })
  })
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await expect(downloads.getByText(/available right now/)).toHaveCount(1)
  await expect(downloads.getByText('Last month')).toBeHidden()
  isDown = false
  await downloads.getByRole('button', { name: /retry/i }).click()
  await expect(downloads).toContainText('54,321')
  await expect(downloads.getByRole('slider')).toBeVisible()
})

test('the README chart follows the period and background and copies its Markdown', async ({
  page,
  goto,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const charts: string[] = []
  await page.route('**/api/pypi/stats/**', route => {
    const url = new URL(route.request().url())
    if (!url.pathname.endsWith('/chart.svg')) return route.fulfill({ status: 503 })
    charts.push(url.search)
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="200"/>',
    })
  })
  await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
  const downloads = page.locator('#downloads')
  await expect(downloads.getByRole('button', { name: /retry/i }).first()).toBeVisible()
  expect(charts).toEqual([])

  const toggle = downloads.getByRole('button', { name: 'Embed in a README' })
  await toggle.click()
  await expect(
    downloads.getByRole('img', { name: 'Downloads of requests in the last 180 days' }),
  ).toBeVisible()
  await toggle.click()
  await expect(downloads.getByRole('button', { name: 'Copy Markdown' })).toBeHidden()
  await toggle.click()
  await downloads.getByRole('button', { name: '90 days', exact: true }).click()
  await downloads.getByRole('button', { name: 'Dark', exact: true }).click()
  await downloads.getByRole('button', { name: 'Copy Markdown' }).click()
  await expect(downloads.getByRole('button', { name: 'copied!' })).toBeVisible()
  const markdown = await page.evaluate(() => navigator.clipboard.readText())
  expect(markdown).toMatch(
    /^\[!\[Downloads of requests in the last 90 days\]\(https?:\/\/[^/]+\/api\/pypi\/stats\/requests\/chart\.svg\?days=90&theme=dark\)\]\(https?:\/\/[^/]+\/package\/requests\)$/,
  )
  await expect.poll(() => charts.at(-1)).toBe('?days=90&theme=dark')
})

test('download history stays available while release metadata is down', async ({ page, goto }) => {
  await page.route('**/api/pypi/stats/requests/*', route => {
    const series = route.request().url().split('/').at(-1)
    return route.fulfill({
      json: {
        series,
        refreshedAt: Date.now(),
        stale: false,
        data:
          series === 'recent'
            ? { last_day: 321, last_week: 4321, last_month: 54321 }
            : [{ category: 'without_mirrors', date: yesterday(), downloads: 321 }],
      },
    })
  })
  await goto('/package-stats/requests/v/2.32.5?days=7', { waitUntil: 'hydration' })
  const outage = Promise.withResolvers<void>()
  let down = true
  await page.route(/\/api\/pypi\/package\/requests\?.*version=2\.32\.4/, async route => {
    if (!down) return route.fallback()
    await outage.promise
    await route.fulfill({ status: 503 })
  })
  await page.getByRole('button', { name: /^2\.32\.5/ }).click()
  await page.getByRole('button', { name: 'Expand' }).click()
  await page.getByRole('option', { name: '2.32.4', exact: true }).click()
  await expect(page).toHaveURL(/\/v\/2\.32\.4\?days=7$/)
  await expect(page.locator('#downloads').getByRole('slider')).toBeVisible()
  outage.resolve()
  await expect(page.getByText('Couldn’t load this release.')).toBeVisible()
  down = false
  await page.getByRole('button', { name: /retry/i }).click()
  await expect(
    page.getByRole('heading', { name: 'Wheel coverage for requests 2.32.4' }),
  ).toBeVisible()
})
