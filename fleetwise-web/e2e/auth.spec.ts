import { expect, test } from '@playwright/test'
import {
  account,
  configuredBrowserOrigins,
  login,
  logout,
  monitorRuntime,
} from './support/fleetwise'

test.describe('authentication and development CORS', () => {
  test('invalid credentials are announced, recoverable, and do not reveal account details', async ({ page }) => {
    const assertRuntimeClean = monitorRuntime(page, [401])
    const manager = account('MANAGER')
    await page.goto('/login')
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible()
    await page.getByLabel('Email').fill(manager.email)
    await page.getByLabel('Password').fill('intentionally-invalid')
    const response = page.waitForResponse((item) =>
      item.url().includes('/api/auth/login') && item.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Sign in' }).click()
    expect((await response).status()).toBe(401)
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.')
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()

    await page.getByLabel('Password').fill(manager.password)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
    assertRuntimeClean()
  })

  test('protected routing, logout, and cross-user cache isolation remain intact', async ({ page }) => {
    const assertRuntimeClean = monitorRuntime(page)
    const manager = account('MANAGER')
    const driver = account('ASSIGNED_DRIVER')
    await page.goto('/maintenance')
    await expect(page).toHaveURL(/\/login$/)

    await login(page, manager)
    await page.goto('/maintenance')
    await expect(page.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible()
    await logout(page)

    await login(page, driver)
    await page.goto('/maintenance')
    await expect(page.getByText(manager.email, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Create schedule' })).toHaveCount(0)
    assertRuntimeClean()
  })

  test('both documented loopback origins complete browser preflight and login', async ({ browser }) => {
    const manager = account('MANAGER')
    for (const origin of configuredBrowserOrigins()) {
      const context = await browser.newContext()
      const page = await context.newPage()
      const assertRuntimeClean = monitorRuntime(page)
      const client = await context.newCDPSession(page)
      const preflightUrls: string[] = []
      await client.send('Network.enable')
      client.on('Network.requestWillBeSent', ({ request }) => {
        if (request.method === 'OPTIONS') preflightUrls.push(request.url)
      })
      await page.goto(`${origin}/login`)
      await page.getByLabel('Email').fill(manager.email)
      await page.getByLabel('Password').fill(manager.password)
      const loginResponse = page.waitForResponse((response) =>
        response.request().method() === 'POST' && response.url().includes('/api/auth/login'),
      )
      await page.getByRole('button', { name: 'Sign in' }).click()
      const response = await loginResponse
      expect(response.status()).toBe(200)
      expect(response.headers()['access-control-allow-origin']).toBe(origin)
      expect(preflightUrls.some((url) => url.includes('/api/auth/login'))).toBe(true)
      await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
      assertRuntimeClean()
      await context.close()
    }
  })
})
