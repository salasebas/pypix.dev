import { expect, test } from './test-utils'

test.describe('PyPI URL Compatibility', () => {
  test('browses public packages without an account', async ({ page, goto }) => {
    const authRequests: string[] = []
    page.on('request', request => {
      if (new URL(request.url()).pathname.startsWith('/api/auth/')) authRequests.push(request.url())
    })

    for (const path of [
      '/search?q=django',
      '/compare?packages=requests,django',
      '/package/requests',
      '/package/requests/v/2.32.5',
      '/package-code/requests/v/2.32.5',
    ]) {
      const response = await goto(path, { waitUntil: 'hydration' })
      expect(response?.status(), path).toBe(200)
      await expect(page.locator('a[href^="/api/auth/"], #auth-modal')).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: /^(sign in|sign out|log in|log out)$/i }),
      ).toHaveCount(0)
      const cookies = await page.context().cookies()
      expect(
        cookies.map(cookie => cookie.name),
        path,
      ).not.toContainEqual(expect.stringMatching(/^(h3$|atproto_oauth_req)/))
    }
    await expect(
      page.getByRole('table').getByRole('link', { name: 'requests-2.32.5.dist-info' }),
    ).toBeVisible()
    expect(authRequests).toEqual([])
  })

  test('compares the files PyPI published for two releases', async ({ page, goto }) => {
    let workers = 0
    page.on('worker', () => workers++)
    await goto('/diff/requests/v/2.32.4...2.32.5', { waitUntil: 'hydration' })
    await page.getByRole('button', { name: '__init__.py' }).click()

    const changes = page.locator('.diff-table')
    await expect(changes).toContainText('2.32.4')
    await expect(changes).toContainText('2.32.5')
    await page.getByRole('button', { name: 'METADATA' }).click()
    await expect(changes).toContainText('Version: 2.32')
    expect(workers).toBe(1)
  })

  test('opens a compared file from the distribution it was read from', async ({ page, goto }) => {
    await goto('/diff/requests/v/2.32.5...2.32.4?file=requests-2.32.4.dist-info/METADATA', {
      waitUntil: 'hydration',
    })
    const href = await page.getByRole('link', { name: 'View file' }).getAttribute('href')
    await goto(href!, { waitUntil: 'hydration' })

    await expect(page.getByText('Version: 2.32.4', { exact: true })).toBeVisible()
  })

  for (const file of [
    'foo %d bar/placeholder',
    'src/what?.txt',
    '?first.txt',
    'tests/img_#1.txt',
  ]) {
    test(`opens ${file} in a new tab using the server fallback`, async ({ page, goto }) => {
      await goto(`/diff/requests/v/2.32.5...2.32.4?file=${encodeURIComponent(file)}`, {
        waitUntil: 'hydration',
      })
      await page.context().addInitScript(() => {
        Object.defineProperty(window, 'DecompressionStream', { value: undefined })
      })
      const opened = page.waitForEvent('popup')
      await page.getByRole('link', { name: 'View file' }).click()
      const tab = await opened

      await expect(tab).toHaveTitle(`${file} - requests 2.32.4 - pypix`)
      await expect(tab.getByText(`Wheel file: ${file}`, { exact: true })).toBeVisible()
    })
  }

  test('keeps the requested distribution when switching versions', async ({ page, goto }) => {
    await goto('/package-code/requests/v/2.32.5/requests/__init__.py?filePreference=wheels', {
      waitUntil: 'hydration',
    })
    await page.getByRole('button', { name: '2.32.5 latest' }).click()
    await page.getByRole('listbox').getByRole('button', { name: 'Expand' }).click()
    await page.getByRole('option', { name: '2.32.4' }).click()

    await expect(page).toHaveURL(
      /\/package-code\/requests\/v\/2\.32\.4\/requests\/__init__\.py\?filePreference=wheels$/,
    )
    await expect(page.getByText('__version__ = "2.32.4"')).toBeVisible()
  })

  test('keeps the downloaded release while browsing its files', async ({ page, goto }) => {
    let workers = 0
    page.on('worker', () => workers++)
    await goto('/package-code/requests/v/2.32.5', { waitUntil: 'hydration' })
    const listing = page.getByRole('table')
    await listing.getByRole('link', { name: /^requests(?!-)/ }).click()
    await listing.getByRole('link', { name: '__init__.py' }).click()

    await expect(page.getByText('__version__ = "2.32.5"')).toBeVisible()
    expect(workers).toBe(1)

    await page.locator('#L1').click()
    await expect(page.locator('.line.highlighted')).toHaveCount(1)
    await page.getByRole('button', { name: 'requests-2.32.5.dist-info' }).click()
    await page.getByRole('main').getByRole('link', { name: 'METADATA' }).click()
    await expect(page.getByText('Version: 2.32.5', { exact: true })).toBeVisible()
    await expect(page.locator('.line.highlighted')).toHaveCount(0)
  })

  test.describe('Package Pages', () => {
    test('/package/requests -> package page', async ({ page, goto }) => {
      await goto('/package/requests', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('h1')).toContainText('requests')
      await expect(
        page
          .locator('[data-testid="version-selector-button"]')
          .locator('text=/\\d+\\.\\d+\\.\\d+/'),
      ).toBeVisible()
    })

    test('/package/django -> package page', async ({ page, goto }) => {
      await goto('/package/django', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('h1')).toContainText('django')
    })

    test('/package/requests/v/2.32.5 -> specific version', async ({ page, goto }) => {
      await goto('/package/requests/v/2.32.5', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('h1')).toContainText('requests')
      await expect(
        page.locator('[data-testid="version-selector-button"]').locator('text=2.32.5'),
      ).toBeVisible()
    })

    for (const path of ['/package/nonexistent-pkg-12345', '/package/requests/v/99999.0.0']) {
      test(`${path} → 404 handling`, async ({ page, goto }) => {
        const response = await goto(path, { waitUntil: 'domcontentloaded' })
        expect(response?.status()).toBe(404)
        await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible()
      })
    }
  })

  test.describe('Documentation links', () => {
    test('opens the documentation published for the selected release', async ({ page, goto }) => {
      await goto('/package/requests/v/2.32.5', { waitUntil: 'hydration' })

      const docs = page
        .getByRole('navigation', { name: 'Package' })
        .getByRole('link', { name: 'docs' })
      await expect(docs).toHaveAttribute('href', 'https://requests.readthedocs.io/')
    })

    test('keeps the package header when the compared release does not exist', async ({
      page,
      goto,
    }) => {
      await goto('/diff/requests/v/99999.0.0...2.32.5', { waitUntil: 'hydration' })

      await expect(page.getByRole('heading', { level: 1, name: 'requests' })).toBeVisible()
      const navigation = page.getByRole('navigation', { name: 'Package' })
      await expect(navigation.getByRole('link', { name: 'code' })).toBeVisible()
      await expect(navigation.getByRole('link', { name: 'docs' })).toHaveCount(0)
    })

    for (const [path, location] of [
      ['/package-docs/Django/v/6.1.4', '/package/django/v/6.1.4'],
      ['/package-docs/Django', '/package/django'],
      ['/docs/requests/v/2.32.5?tab=api', '/package/requests/v/2.32.5?tab=api'],
      ['/package/docs/requests', '/package/requests'],
    ] as const) {
      test(`${path} → ${location}`, async ({ request }) => {
        const response = await request.get(path, { maxRedirects: 0 })
        expect(response.status()).toBe(301)
        expect(response.headers().location).toBe(location)
      })
    }

    for (const path of [
      '/package/docs/versions',
      '/package/docs/v/0.1.0',
      '/package/docs/_payload.json',
    ]) {
      test(`${path} stays on the docs project`, async ({ request }) => {
        const response = await request.get(path, { maxRedirects: 0 })
        expect(response.status()).not.toBe(301)
      })
    }
  })

  test.describe('Search Pages', () => {
    test('/search?q=django -> search results', async ({ page, goto }) => {
      await goto('/search?q=django', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('input[type="search"]')).toHaveValue('django')
      await expect(page.locator('text=/found \\d+/i')).toBeVisible()
    })

    test('/search?q=fastapi -> search results', async ({ page, goto }) => {
      await goto('/search?q=fastapi', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('input[type="search"]')).toHaveValue('fastapi')
      await expect(page.locator('text=/found \\d+/i')).toBeVisible()
    })

    test('/search → empty search page', async ({ page, goto }) => {
      await goto('/search', { waitUntil: 'domcontentloaded' })

      // Should show empty state prompt
      await expect(page.locator('text=/start typing/i')).toBeVisible()
    })
  })

  test.describe('User Profile Pages', () => {
    test('/~qwerzl → user profile', async ({ page, goto }) => {
      await goto('/~qwerzl', { waitUntil: 'hydration' })

      // Should show username
      await expect(page.locator('h1')).toContainText('~qwerzl')

      await expect(page.locator('text=/\\d+\\s+public\\s+package/i').first()).toBeVisible({
        timeout: 15000,
      })
    })

    test('/~nonexistent-user-12345 → empty user handling', async ({ page, goto }) => {
      await goto('/~nonexistent-user-12345', { waitUntil: 'domcontentloaded' })

      // Should show username in header
      await expect(page.locator('h1')).toContainText('~nonexistent-user-12345')
      // Should show empty state message
      await expect(page.getByText('No public packages found for')).toBeVisible()
    })
  })

  test.describe('Organization Pages', () => {
    test('/org/nuxt → organization page', async ({ page, goto }) => {
      await goto('/org/nuxt', { waitUntil: 'domcontentloaded' })

      // Should show org name
      await expect(page.locator('h1')).toContainText('@nuxt')
      // Should show packages heading
      await expect(page.getByRole('heading', { name: 'Packages' })).toBeVisible()
    })

    test('/org/nonexistent-org-12345 → 404 handling', async ({ page, goto }) => {
      await goto('/org/nonexistent-org-12345', { waitUntil: 'domcontentloaded' })

      // Should show 404 error page
      await expect(page.locator('h1')).toContainText('Organization not found')
    })
  })

  test.describe('Edge Cases', () => {
    test('package name with dots: /package/zope.interface', async ({ page, goto }) => {
      await goto('/package/zope.interface', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('h1')).toContainText('zope.interface')
    })

    test('package name with hyphens: /package/charset-normalizer', async ({ page, goto }) => {
      await goto('/package/charset-normalizer', { waitUntil: 'domcontentloaded' })

      await expect(page.locator('h1')).toContainText('charset-normalizer')
    })
  })
})
