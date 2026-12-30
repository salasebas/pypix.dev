import axe from 'axe-core'
import { expect, test } from './test-utils'

declare global {
  interface Window {
    axe: typeof axe
  }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`diff summary and file header are readable in the ${colorScheme} theme`, async ({
    page,
    goto,
  }) => {
    await page.emulateMedia({ colorScheme })
    await goto('/diff/requests/v/2.32.4...2.32.5?file=requests/__init__.py', {
      waitUntil: 'hydration',
    })
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
    await expect(page.locator('.diff-table')).toBeVisible()

    await page.evaluate(axe.source)
    const failures = await page.evaluate(async () => {
      const { violations } = await window.axe.run(
        { include: ['main'], exclude: ['.diff-table'] },
        { runOnly: ['color-contrast'] },
      )
      return violations.flatMap(violation => violation.nodes.map(node => node.html))
    })
    expect(failures).toEqual([])
  })
}
