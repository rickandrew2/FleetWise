import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { account, login, monitorRuntime } from './support/fleetwise'

async function expectNoAxeViolations(page: Page) {
  const result = await new AxeBuilder({ page }).exclude('[data-sonner-toast]').analyze()
  expect(result.violations).toEqual([])
}

test.describe('accessibility and responsive interaction regressions', () => {
  test('login, dashboard, and maintenance have clean representative axe scans', async ({ page }) => {
    const assertRuntimeClean = monitorRuntime(page)
    await page.goto('/login')
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible()
    await expectNoAxeViolations(page)

    await login(page, account('MANAGER'))
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { level: 1, name: 'Fleet Snapshot' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Fuel Cost Trend' })).toBeVisible()
    await expectNoAxeViolations(page)

    await page.goto('/maintenance')
    await expect(page.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Filters' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Odometer observation' })).toHaveCount(0)
    await expectNoAxeViolations(page)
    assertRuntimeClean()
  })

  test('skip link and mobile drawer keyboard behavior remain intact', async ({ browser }) => {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const desktopPage = await desktop.newPage()
    const assertDesktopRuntimeClean = monitorRuntime(desktopPage)
    await login(desktopPage, account('MANAGER'))
    await desktopPage.goto('/maintenance')
    await expect(desktopPage.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible()
    await desktopPage.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await desktopPage.keyboard.press('Tab')
    const skipLink = desktopPage.getByRole('link', { name: 'Skip to main content' })
    await expect(skipLink).toBeVisible()
    await desktopPage.keyboard.press('Enter')
    await expect(desktopPage.locator('#main-content')).toBeFocused()
    assertDesktopRuntimeClean()
    await desktop.close()

    const mobile = await browser.newContext({
      viewport: { width: 375, height: 812 },
      reducedMotion: 'reduce',
    })
    const mobilePage = await mobile.newPage()
    const assertMobileRuntimeClean = monitorRuntime(mobilePage)
    await login(mobilePage, account('MANAGER'))
    await mobilePage.goto('/maintenance')
    expect(await mobilePage.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
    expect(await mobilePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBeLessThanOrEqual(1)

    const menuButton = mobilePage.getByRole('button', { name: 'Open navigation menu' })
    await menuButton.click()
    const drawer = mobilePage.getByRole('dialog', { name: 'Navigation' })
    await expect(drawer).toBeVisible()
    await expect(drawer).toHaveAttribute('aria-modal', 'true')
    expect(await drawer.evaluate((node) => node.contains(document.activeElement))).toBe(true)
    for (let index = 0; index < 12; index += 1) await mobilePage.keyboard.press('Tab')
    expect(await drawer.evaluate((node) => node.contains(document.activeElement))).toBe(true)
    await mobilePage.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(menuButton).toBeFocused()

    await menuButton.click()
    await mobilePage.mouse.click(360, 780)
    await expect(drawer).toBeHidden()
    await menuButton.click()
    await drawer.getByRole('link', { name: 'Alerts', exact: true }).click()
    await expect(drawer).toBeHidden()
    await expect(mobilePage).toHaveURL(/\/alerts$/)
    assertMobileRuntimeClean()
    await mobile.close()
  })
})
