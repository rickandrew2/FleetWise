import { expect, type Locator, type Page } from '@playwright/test'

export interface TestAccount {
  email: string
  password: string
}

export function monitorRuntime(page: Page, allowedHttpStatuses: number[] = []) {
  const pageErrors: string[] = []
  const failedRequests: string[] = []
  const unexpectedResponses: string[] = []
  const consoleErrors: string[] = []

  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || 'unknown error'
    const isCanceledVitePrebundle = failure === 'net::ERR_ABORTED' && request.url().includes('/node_modules/.vite/deps/')
    if (!isCanceledVitePrebundle) {
      failedRequests.push(`${request.method()} ${request.url()}: ${failure}`)
    }
  })
  page.on('response', (response) => {
    if (response.status() >= 400 && !allowedHttpStatuses.includes(response.status())) {
      unexpectedResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }
  })
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      consoleErrors.push(message.text())
    }
  })

  return () => {
    expect(pageErrors, 'uncaught browser page errors').toEqual([])
    expect(failedRequests, 'failed browser requests').toEqual([])
    expect(unexpectedResponses, 'unexpected HTTP error responses').toEqual([])
    expect(consoleErrors, 'browser console errors').toEqual([])
  }
}

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required for FleetWise E2E tests`)
  return value
}

export function account(role: 'MANAGER' | 'ASSIGNED_DRIVER' | 'OTHER_DRIVER'): TestAccount {
  return {
    email: requiredEnvironment(`FLEETWISE_E2E_${role}_EMAIL`),
    password: requiredEnvironment(`FLEETWISE_E2E_${role}_PASSWORD`),
  }
}

export function apiBaseUrl() {
  return process.env.FLEETWISE_E2E_API_URL?.trim() || 'http://localhost:8080'
}

export function configuredBrowserOrigins() {
  return (process.env.FLEETWISE_E2E_BROWSER_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

export function assertDisposableWriteEnvironment() {
  const writesEnabled = process.env.FLEETWISE_E2E_ENABLE_WRITES === 'true'
  const disposableConfirmed = process.env.FLEETWISE_E2E_DISPOSABLE_DATABASE === 'true'
  if (writesEnabled && !disposableConfirmed) {
    throw new Error(
      'Write-capable E2E tests require FLEETWISE_E2E_DISPOSABLE_DATABASE=true. Refusing to write to an unconfirmed database.',
    )
  }
  return writesEnabled && disposableConfirmed
}

export function requiredWriteFixtureVehicle() {
  return requiredEnvironment('FLEETWISE_E2E_VEHICLE_PLATE')
}

export async function login(page: Page, credentials: TestAccount, origin?: string) {
  await page.goto(`${origin || ''}/login`)
  await page.getByLabel('Email').fill(credentials.email)
  await page.getByLabel('Password').fill(credentials.password)
  const loginResponse = page.waitForResponse((response) =>
    response.url().includes('/api/auth/login') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Sign in' }).click()
  expect((await loginResponse).status()).toBe(200)
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
}

export async function logout(page: Page) {
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('FLEETWISE_TOKEN'))).toBeNull()
}

export function isoDate(offsetDays = 0) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

export function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00`)
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

export function scheduleCard(page: Page, title: string) {
  return page
    .getByRole('heading', { name: title, exact: true })
    .locator('xpath=ancestor::*[.//button[contains(normalize-space(.), "Details & history")]][1]')
}

export async function selectVehicleByPlate(root: Page | Locator, plate: string) {
  const select = root.getByLabel('Vehicle')
  const option = await select.locator('option').evaluateAll((nodes, expectedPlate) =>
    nodes.map((node) => ({ value: (node as HTMLOptionElement).value, text: node.textContent || '' }))
      .find((candidate) => candidate.text.includes(expectedPlate)), plate)
  if (!option) throw new Error(`Fixture vehicle ${plate} is unavailable`)
  await select.selectOption(option.value)
}
