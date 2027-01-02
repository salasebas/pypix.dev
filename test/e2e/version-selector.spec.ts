import { expect, test } from './test-utils'

test('dragging the drawn scrollbar scrolls a long version list', async ({ page, goto }) => {
  await page.route('**/api/pypi/package/requests?history=all', route => {
    const versions = Array.from({ length: 60 }, (_, index) => `2.32.${index}`)
    return route.fulfill({
      json: {
        'name': 'requests',
        'dist-tags': { latest: '2.32.59' },
        'time': {},
        'versions': Object.fromEntries(versions.map(version => [version, { version }])),
      },
    })
  })
  await goto('/package/requests', { waitUntil: 'hydration' })
  await page.locator('button[aria-haspopup="listbox"]').first().click()
  const listbox = page.getByRole('listbox')
  await listbox.getByRole('button', { name: 'Expand' }).first().click()
  const thumb = page.locator('[data-slot="scroll-area-thumb"]')
  await expect(thumb).toBeVisible()

  const box = (await thumb.boundingBox())!
  const x = box.x + box.width / 2
  await page.mouse.move(x, box.y + 5)
  await page.mouse.down()
  await page.mouse.move(x, box.y + 105, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => listbox.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  await expect(listbox).toBeVisible()
})
