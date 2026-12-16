import type { Page } from '@playwright/test'
import { expect, test } from './test-utils'

const PAGES = [
  '/',
  '/about',
  '/settings',
  '/privacy',
  '/compare',
  '/search',
  '/package/nuxt',
  '/search?q=vue',
] as const

// ---------------------------------------------------------------------------
// Test matrix
//
// For each user setting, we test two states across all pages:
//   1. undefined — empty localStorage, the default/fresh-install experience
//   2. a non-default value — verifies hydration still works when the user has
//      changed that setting from its default
// ---------------------------------------------------------------------------

test.describe('Hydration', () => {
  test('brand preview restores the accent on mobile without horizontal overflow', async ({
    page,
    goto,
    hydrationErrors,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await injectLocalStorage(page, { 'npmx-settings': JSON.stringify({ colorPalette: 'Iris' }) })
    await goto('/brand', { waitUntil: 'hydration' })
    await expect(page.getByRole('radio', { name: 'Iris' })).toBeChecked()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true)
    expect(hydrationErrors).toEqual([])
  })

  test('interface style updates fields and cards and survives navigation', async ({
    page,
    goto,
    hydrationErrors,
  }) => {
    await goto('/settings', { waitUntil: 'hydration' })
    const style = page.getByRole('combobox', { name: /interface style/i })
    const card = page.getByRole('group', { name: /appearance/i })
    await expect(style).toHaveValue('original')
    await expect(card).toHaveCSS('border-radius', '8px')

    await style.selectOption('rounded')
    await expect(style).toHaveCSS('border-radius', '18px')
    await expect(card).toHaveCSS('border-radius', '24px')

    await goto('/settings', { waitUntil: 'hydration' })
    await expect(style).toHaveValue('rounded')
    await expect(style).toHaveCSS('border-radius', '18px')
    await expect(card).toHaveCSS('border-radius', '24px')

    await style.selectOption('original')
    await expect(style).toHaveCSS('border-radius', '6px')
    await expect(card).toHaveCSS('border-radius', '8px')
    expect(hydrationErrors).toEqual([])
  })

  test('invalid appearance settings fall back without losing valid choices', async ({
    page,
    goto,
    hydrationErrors,
  }) => {
    await injectLocalStorage(page, {
      'npmx-settings': JSON.stringify({
        colorPalette: 42,
        accentColorId: 'invalid',
        preferredBackgroundTheme: 'stone',
        uiStyle: 'missing',
      }),
    })
    await goto('/settings', { waitUntil: 'hydration' })
    await expect(page.getByRole('combobox', { name: /interface style/i })).toHaveValue('original')
    await expect(
      page.getByRole('group', { name: 'Accent colors' }).getByRole('radio', { name: 'Python' }),
    ).toBeChecked()
    await expect(page.getByRole('radio', { name: 'Stone' })).toBeChecked()
    expect(hydrationErrors).toEqual([])
  })

  test('settings restores the selected color palette', async ({ page, goto, hydrationErrors }) => {
    await goto('/settings', { waitUntil: 'hydration' })
    const accents = page.getByRole('group', { name: 'Accent colors' })
    const backgrounds = page.getByRole('group', { name: 'Background shade' })
    await expect(accents.getByRole('radio', { name: 'Python' })).toBeChecked()
    await expect(backgrounds.getByRole('radio', { name: 'Python' })).toBeChecked()
    await accents.getByRole('radio', { name: 'Python' }).press('ArrowRight')

    await goto('/settings', { waitUntil: 'hydration' })
    await expect(accents.getByRole('radio', { name: 'Menta' })).toBeChecked()
    await expect(backgrounds.getByRole('radio', { name: 'Python' })).toBeChecked()
    expect(hydrationErrors).toEqual([])
  })

  test.describe('no user settings (empty localStorage)', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ goto, hydrationErrors }) => {
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })

  // Default: "system" → test explicit "dark"
  test.describe('color mode: dark', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ page: pw, goto, hydrationErrors }) => {
        await injectLocalStorage(pw, { 'npmx-color-mode': 'dark' })
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })

  // Default: null → test "violet"
  test.describe('accent color: violet', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ page: pw, goto, hydrationErrors }) => {
        await injectLocalStorage(pw, {
          'npmx-settings': JSON.stringify({ accentColorId: 'violet' }),
        })
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })

  // Default: null → test "slate"
  test.describe('background theme: slate', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ page: pw, goto, hydrationErrors }) => {
        await injectLocalStorage(pw, {
          'npmx-settings': JSON.stringify({ preferredBackgroundTheme: 'slate' }),
        })
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })

  // Default: "uv" → test "pip"
  test.describe('package manager: pip', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ page: pw, goto, hydrationErrors }) => {
        await injectLocalStorage(pw, {
          'npmx-pm': JSON.stringify('pip'),
        })
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })

  // Default: "en-US" (LTR) → test "ar-EG" (RTL)
  test.describe('locale: ar-EG (RTL)', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ page: pw, goto, hydrationErrors }) => {
        await injectLocalStorage(pw, {
          'npmx-settings': JSON.stringify({ selectedLocale: 'ar-EG' }),
        })
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })

  // Default: false → test true
  test.describe('relative dates: enabled', () => {
    for (const page of PAGES) {
      test(`${page}`, async ({ page: pw, goto, hydrationErrors }) => {
        await injectLocalStorage(pw, {
          'npmx-settings': JSON.stringify({ relativeDates: true }),
        })
        await goto(page, { waitUntil: 'hydration' })

        expect(hydrationErrors).toEqual([])
      })
    }
  })
})

async function injectLocalStorage(page: Page, entries: Record<string, string>) {
  await page.addInitScript((e: Record<string, string>) => {
    for (const [key, value] of Object.entries(e)) {
      localStorage.setItem(key, value)
    }
  }, entries)
}
