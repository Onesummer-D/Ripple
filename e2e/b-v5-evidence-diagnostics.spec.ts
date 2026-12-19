import { expect, test } from '@playwright/test'

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'narrow-mobile', width: 375, height: 844 },
]

for (const viewport of viewports) {
  test(`B v5 archive diagnostics is usable at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('/m3-b-v5-evidence-diagnostics.html')
    await expect(page.getByTestId('bv5-evidence-diagnostics')).toBeVisible()
    await expect(page.getByTestId('bv5-evidence-diagnostics')).toHaveAttribute('data-archive-verification', 'matched')
    await expect(page.locator('.bv5-evidence-source-badge')).toHaveText(/离线归档核验通过 · content-only/)
    await expect(page.getByText('真实诊断归档')).toBeVisible()
    await expect(page.getByTestId('bv5-evidence-summary')).toContainText('34/123')
    await expect(page.getByTestId('bv5-evidence-summary')).toContainText('34/147')
    await expect(page.getByTestId('bv5-evidence-summary')).toContainText('113')
    await expect(page.getByTestId('bv5-record-list')).toContainText('显示 123 / 123 条')
    await expect(page.getByText(/原始 row ID 未提供/)).toBeVisible()
    await expect(page.getByTestId('bv5-evidence-detail')).toContainText('sourcePointer')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    await page.getByTestId('bv5-tab-AC6.4').click()
    await expect(page.getByTestId('bv5-record-list')).toContainText('显示 147 / 147 条')
    await expect(page.getByTestId('bv5-record-list')).toContainText('UNKNOWN')
    await page.getByTestId('bv5-search').fill('Footer')
    await expect(page.getByTestId('bv5-record-list')).toContainText('Footer')
    await page.getByTestId('bv5-evidence-row').first().click()
    await expect(page.getByTestId('bv5-evidence-detail')).toContainText('SourceGraph 可信证明')
    await page.screenshot({ path: `test-results/b-v5-evidence-${viewport.name}.png`, fullPage: true })
  })
}
