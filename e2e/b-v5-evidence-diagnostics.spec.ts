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
    const response = page.waitForResponse(r => r.url().endsWith('/m3-p2-joint-replay-result.json') && r.ok())
    await page.goto('/m3-b-v5-evidence-diagnostics.html')
    await expect(page.getByTestId('bv5-evidence-diagnostics')).toBeVisible()
    await expect(page.getByTestId('bv5-evidence-diagnostics')).toHaveAttribute('data-archive-verification', 'matched')
    await expect(page.locator('.bv5-evidence-source-badge')).toHaveText(/离线归档核验通过 · content-only/)
    const replay = await (await response).json()
    expect(replay.records).toHaveLength(270)
    await expect(page.getByTestId('bv5-evidence-row')).toHaveCount(123)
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
    await expect(page.getByTestId('bv5-evidence-row')).toHaveCount(147)
    await expect(page.locator('.bv5-evidence-row-status').filter({ hasText: 'UNKNOWN' })).toHaveCount(113)
    await page.getByTestId('bv5-search').fill('Footer')
    await expect(page.getByTestId('bv5-record-list')).toContainText('Footer')
    await page.getByTestId('bv5-evidence-row').first().click()
    await expect(page.getByTestId('bv5-evidence-detail')).toContainText('SourceGraph 可信证明')
    await page.screenshot({ path: `test-results/b-v5-evidence-${viewport.name}.png`, fullPage: true })
  })
}

for (const field of ['artifactSha256', 'matrixSha256', 'display', 'missing']) {
  test(`joint replay rejects invalid ${field} without preview fallback`, async ({ page }) => {
    await page.route('**/m3-p2-joint-replay-result.json', async route => {
      if (field === 'missing') return route.fulfill({ status: 404 })
      const json = await (await route.fetch()).json()
      if (field === 'display') json.records[0].display.file = 'wrong.css'
      else json[field] = '0'.repeat(64)
      await route.fulfill({ json })
    })
    await page.goto('/m3-b-v5-evidence-diagnostics.html')
    await expect(page.getByRole('alert')).toContainText(field === 'missing' ? '404' : field === 'display' ? '内容摘要' : '冻结输入哈希')
    await expect(page.getByTestId('bv5-evidence-diagnostics')).toHaveAttribute('data-archive-verification', 'unavailable')
    await expect(page.getByTestId('bv5-record-list')).toHaveCount(0)
  })
}
