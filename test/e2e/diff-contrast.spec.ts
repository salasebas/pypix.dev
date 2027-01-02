import axe from 'axe-core'
import { expect, test } from './test-utils'

declare global {
  interface Window {
    axe: typeof axe
  }
}

const requirements = {
  '2.32.4': ['certifi==1.0.0', 'idna==1.0.0', 'urllib3==1.0.0', 'chardet==1.0.0'],
  '2.32.5': ['certifi==2.0.0', 'idna==1.1.0', 'urllib3==1.0.1', 'charset-normalizer==1.0.0'],
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`diff summary, dependencies and file header are readable in the ${colorScheme} theme`, async ({
    page,
    goto,
  }) => {
    for (const [version, requiresDist] of Object.entries(requirements)) {
      await page.route(`https://pypi.org/pypi/requests/${version}/json`, route =>
        route.fulfill({
          json: {
            info: { requires_dist: requiresDist },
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
    await page.emulateMedia({ colorScheme })
    await goto('/diff/requests/v/2.32.4...2.32.5?file=requests/__init__.py', {
      waitUntil: 'hydration',
    })
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
    await expect(page.locator('.diff-table')).toBeVisible()
    await page.getByText('Dependencies (5)').click()
    for (const badge of ['major', 'minor', 'patch']) {
      await expect(page.getByText(badge, { exact: true })).toBeVisible()
    }
    const panel = page.getByRole('button', { name: 'Dependencies (5)' }).locator('xpath=../../..')
    await expect
      .poll(() => panel.evaluate(node => node.getAnimations({ subtree: true }).length))
      .toBe(0)

    await page.evaluate(axe.source)
    const failures = await page.evaluate(async () => {
      const { violations, incomplete } = await window.axe.run(
        { include: ['main'], exclude: ['.diff-table'] },
        { runOnly: ['color-contrast'] },
      )
      return [...violations, ...incomplete].flatMap(result => result.nodes.map(node => node.html))
    })
    expect(failures).toEqual([])
  })
}
