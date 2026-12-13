import { expect, test } from '@playwright/test'

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'narrow-mobile', width: 375, height: 844 },
]

for (const viewport of viewports) {
  test(`M3 graph evidence fixture is readable at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/m3-graph-evidence-fixture.html')

    const panel = page.getByTestId('graph-evidence-diagnostics')
    await expect(panel).toBeVisible()
    await expect(page.getByText('关系证据诊断')).toBeVisible()
    await expect(page.getByText(/开发 Fixture 仅用于界面预研/)).toBeVisible()
    await expect(page.getByTestId('graph-evidence-status-fixture-ac62-source-use-proven')).toContainText('SOURCE-PROVEN')
    await expect(page.getByTestId('graph-evidence-status-fixture-runtime-observed')).toContainText('RUNTIME-OBSERVED')
    await expect(page.getByTestId('graph-evidence-status-fixture-evidence-unavailable')).toContainText('EVIDENCE UNAVAILABLE')
    const provenCard = page.getByTestId('graph-evidence-fixture-ac62-source-use-proven')
    await expect(provenCard.getByText('src/content/campaign.ts')).toBeVisible()
    await expect(provenCard.getByText('rel-ac62-home-hero-title', { exact: true })).toBeVisible()

    const noHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(noHorizontalOverflow).toBe(true)
    await page.screenshot({ path: `test-results/m3-graph-evidence-${viewport.name}.png`, fullPage: true })
  })
}
