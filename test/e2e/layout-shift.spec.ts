import type { Page } from '@playwright/test'
import { expect, test } from './test-utils'

const SLOW_RESPONSE_MS = 400

const LINUX_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const MAC_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]

const PAGES = [
  { path: '/', content: 'a fast, modern browser for the PyPI registry' },
  { path: '/about', content: 'about' },
  { path: '/search?q=requests', content: 'End of results' },
  { path: '/compare', content: 'Select packages to compare' },
  { path: '/compare?packages=requests@2.32.5,requests@2.32.4', content: 'Comparison' },
  { path: '/package/requests', content: 'Python HTTP for Humans' },
  { path: '/package/requests/versions', content: 'Version History' },
  { path: '/package-code/requests/v/2.32.5', content: 'requests-2.32.5.dist-info' },
  { path: '/package-timeline/requests/v/2.32.5', content: '2.32.4' },
  { path: '/package-stats/requests/v/2.32.5', content: 'Wheel coverage' },
  { path: '/diff/requests/v/2.32.4...2.32.5', content: 'Select a file' },
]

const NAVIGATIONS = [
  { from: '/search?q=requests', to: '/package/requests', content: 'Python HTTP for Humans' },
  {
    from: '/package/requests/v/2.32.5',
    to: '/package-code/requests/v/2.32.5',
    content: 'requests-2.32.5.dist-info',
  },
  {
    from: '/package/requests/v/2.32.5',
    to: '/package-timeline/requests/v/2.32.5',
    content: '2.32.4',
  },
  {
    from: '/package/requests/v/2.32.5',
    to: '/package-stats/requests/v/2.32.5',
    content: 'Wheel coverage',
  },
  {
    from: '/package/requests/v/2.32.4',
    to: '/diff/requests/v/2.32.4...2.32.5',
    content: 'Select a file',
  },
]

interface LayoutShift {
  value: number
  sources: string[]
}

interface LayoutShiftEntry extends PerformanceEntry {
  value: number
  hadRecentInput: boolean
  sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[]
}

declare global {
  interface Window {
    layoutShifts: LayoutShift[]
    layoutShiftsSince: number
  }
}

async function observeLayoutShifts(page: Page) {
  await page.addInitScript(() => {
    window.layoutShifts = []
    window.layoutShiftsSince = 0
    const rect = ({ x, y, width, height }: DOMRectReadOnly) =>
      [x, y, width, height].map(Math.round).join(',')

    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as LayoutShiftEntry[]) {
        if (entry.hadRecentInput || entry.startTime < window.layoutShiftsSince) continue
        window.layoutShifts.push({
          value: entry.value,
          sources: entry.sources.map(({ node, previousRect, currentRect }) => {
            const name =
              node instanceof Element ? `${node.localName}.${node.className}` : node?.nodeName
            return `${name} ${rect(previousRect)} -> ${rect(currentRect)}`
          }),
        })
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

async function delayResponses(page: Page, pattern: string | RegExp) {
  await page.route(pattern, async route => {
    await new Promise(resolve => setTimeout(resolve, SLOW_RESPONSE_MS))
    await route.fallback()
  })
}

async function mockReleaseArchives(page: Page) {
  for (const version of ['2.32.4', '2.32.5']) {
    await page.route(`https://pypi.org/pypi/requests/${version}/json`, route =>
      route.fulfill({
        json: {
          info: { requires_dist: [] },
          urls: [
            {
              filename: `requests-${version}-py3-none-any.whl`,
              packagetype: 'bdist_wheel',
              url: `https://files.pythonhosted.org/packages/requests-${version}.whl`,
              size: 569,
              yanked: false,
            },
          ],
        },
      }),
    )
  }
}

async function collectLayoutShifts(page: Page, content: string) {
  await expect(
    page.locator('main').getByText(content).filter({ visible: true }).first(),
  ).toBeVisible()
  await page.waitForLoadState('networkidle')
  return page.evaluate(
    () =>
      new Promise<LayoutShift[]>(resolve => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, 300, window.layoutShifts)),
        )
      }),
  )
}

async function navigateFromScript(page: Page, to: string) {
  // Chrome leaves shifts out of CLS for 500ms after real input, so the click is scripted.
  await page.evaluate(
    target =>
      new Promise<void>(resolve => {
        const previous = document.querySelector('main')!
        const check = () => {
          if (previous.isConnected) return requestAnimationFrame(check)
          requestAnimationFrame(() => {
            window.layoutShifts = []
            window.layoutShiftsSince = performance.now()
            resolve()
          })
        }
        requestAnimationFrame(check)
        document.querySelector<HTMLElement>(`main a[href="${target}"]`)!.click()
      }),
    to,
  )
}

test.beforeEach(async ({ page }) => {
  await observeLayoutShifts(page)
  await mockReleaseArchives(page)
  await delayResponses(page, /\/api\/|\/_payload\.json|pypi\.org\/|\.(?:ttf|woff2?)$/)
})

for (const viewport of VIEWPORTS) {
  test.describe(`layout shift at ${viewport.width}px`, () => {
    test.use({ viewport, userAgent: LINUX_USER_AGENT })

    for (const { path, content } of PAGES) {
      test(`loading ${path}`, async ({ page, goto }) => {
        await goto(path, { waitUntil: 'hydration' })
        expect(await collectLayoutShifts(page, content)).toEqual([])
      })
    }

    test('loading package statistics with a partial history', async ({ page, goto }) => {
      await page.route('**/api/pypi/stats/requests/*', route => {
        const series = route.request().url().split('/').at(-1)
        return route.fulfill({
          json: {
            series,
            refreshedAt: Date.now(),
            stale: false,
            data:
              series === 'recent'
                ? { last_day: 42, last_week: 42, last_month: 42 }
                : [
                    {
                      category: 'without_mirrors',
                      date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
                      downloads: 42,
                    },
                  ],
          },
        })
      })
      await delayResponses(page, '**/api/pypi/stats/**')
      await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
      expect(await collectLayoutShifts(page, 'Data available for 1 of 180 days')).toEqual([])
    })

    test('loading an empty download history', async ({ page, goto }) => {
      await page.route('**/api/pypi/stats/requests/*', route =>
        route.fulfill({
          json: { series: 'overall', refreshedAt: Date.now(), stale: false, data: [] },
        }),
      )
      await delayResponses(page, '**/api/pypi/stats/**')
      await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
      expect(await collectLayoutShifts(page, 'No data for this period')).toEqual([])
    })

    test('a breakdown that fails late', async ({ page, goto }) => {
      const failure = Promise.withResolvers<void>()
      await page.route('**/api/pypi/stats/requests/*', async route => {
        if (route.request().url().endsWith('/system')) await failure.promise
        await route.fulfill({ status: 503 })
      })
      await goto('/package-stats/requests/v/2.32.5', { waitUntil: 'hydration' })
      await page.getByRole('button', { name: 'OS', exact: true }).click()
      const wheels = page.locator('#wheels')
      await expect(wheels).toContainText('source distribution')
      const before = await wheels.boundingBox()
      failure.resolve()
      await expect(page.getByText(/available right now/)).toBeVisible()
      expect(await wheels.boundingBox()).toEqual(before)
    })

    for (const { from, to, content } of NAVIGATIONS) {
      test(`navigating from ${from} to ${to}`, async ({ page, goto }) => {
        await goto(from, { waitUntil: 'hydration' })
        await page.waitForLoadState('networkidle')
        await navigateFromScript(page, to)
        await expect(page).toHaveURL(url => url.pathname === to)
        expect(await collectLayoutShifts(page, content)).toEqual([])
      })
    }
  })
}

test.describe('layout shift with long translated tabs', () => {
  test.use({ viewport: { width: 800, height: 800 }, userAgent: LINUX_USER_AGENT })

  for (const { locale, docs } of [
    { locale: 'es-ES', docs: 'documentación' },
    { locale: 'pt-BR', docs: 'documentação' },
  ]) {
    test(`keeps the ${locale} package tabs in place when metadata adds more`, async ({
      page,
      goto,
    }) => {
      await page.addInitScript(selectedLocale => {
        localStorage.setItem('npmx-settings', JSON.stringify({ selectedLocale }))
      }, locale)
      await goto('/package/requests/v/2.32.4', { waitUntil: 'hydration' })
      await page.waitForLoadState('networkidle')
      await navigateFromScript(page, '/diff/requests/v/2.32.4...2.32.5')

      expect(await collectLayoutShifts(page, 'what?.txt')).toEqual([])
      await expect(page.getByTestId('package-subheader').getByRole('navigation')).toContainText(
        docs,
      )
    })
  }
})

test.describe('layout shift on macOS', () => {
  test.use({ viewport: { width: 1280, height: 800 }, userAgent: MAC_USER_AGENT })

  test('shows the macOS shortcut without moving the header', async ({ page, goto }) => {
    await goto('/package/requests', { waitUntil: 'hydration' })
    const quickActions = page.getByRole('banner').locator('kbd').filter({ visible: true })
    await expect(quickActions.first()).toHaveText('⌘ K', { useInnerText: true })
    expect(await collectLayoutShifts(page, 'Python HTTP for Humans')).toEqual([])
  })
})

test.describe('layout shift with browser history', () => {
  test.use({ viewport: { width: 360, height: 800 } })

  test('reveals the back button on reload without moving the page', async ({ page, goto }) => {
    await goto('/compare', { waitUntil: 'hydration' })
    await expect(page.getByRole('button', { name: 'back', exact: true })).toBeHidden()
    await page.evaluate(() => history.replaceState({ ...history.state, back: '/' }, ''))
    await page.reload()

    await expect(page.getByRole('button', { name: 'back', exact: true })).toBeVisible()
    expect(await collectLayoutShifts(page, 'Select packages to compare')).toEqual([])
  })
})

test('the home heading and search are visible from the first frame', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      animation.pause()
      animation.currentTime = 0
    }
  })

  for (const selector of ['#intro-header-noodle-default', '#intro-header-tagline', 'main search']) {
    await expect(page.locator(selector)).toHaveCSS('opacity', '1')
  }
})

test('a repeat visit reuses the cached fonts without layout shifts', async ({
  browser,
  baseURL,
}) => {
  // Playwright disables the HTTP cache on pages with routes, so this page has none.
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await observeLayoutShifts(page)
  const fontTransfers = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter(entry => entry.name.endsWith('.woff2'))
        .map(entry => (entry as PerformanceResourceTiming).transferSize),
    )

  await page.goto('/compare')
  await collectLayoutShifts(page, 'Select packages to compare')
  const first = await fontTransfers()
  expect(first.length).toBeGreaterThan(0)
  expect(first.every(size => size > 0)).toBe(true)

  await page.goto('/compare')
  expect(await collectLayoutShifts(page, 'Select packages to compare')).toEqual([])
  expect(await fontTransfers()).toEqual(first.map(() => 0))

  const preloads = await page.locator('link[rel="preload"][as="font"]').all()
  expect(preloads.length).toBeGreaterThan(0)
  for (const font of preloads) {
    const response = await page.request.get((await font.getAttribute('href'))!)
    expect(response.headers()['cache-control']).toContain('immutable')
  }
  await context.close()
})
