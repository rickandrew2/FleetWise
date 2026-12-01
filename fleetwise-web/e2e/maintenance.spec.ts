import { expect, test } from '@playwright/test'
import {
  account,
  addDays,
  apiBaseUrl,
  assertDisposableWriteEnvironment,
  isoDate,
  login,
  logout,
  monitorRuntime,
  requiredWriteFixtureVehicle,
  scheduleCard,
  selectVehicleByPlate,
} from './support/fleetwise'

const writeEnvironmentConfirmed = assertDisposableWriteEnvironment()

test.describe.serial('maintenance lifecycle and resource authorization', () => {
  test.skip(!writeEnvironmentConfirmed, 'Write tests require an explicitly confirmed disposable E2E database')

  let scheduleId = ''
  let scheduleTitle = ''
  let updatedScheduleTitle = ''

  test('manager creates, validates, edits, conflicts, completes, and reviews history and alerts', async ({ page, browser }) => {
    const assertRuntimeClean = monitorRuntime(page)
    const manager = account('MANAGER')
    const vehiclePlate = requiredWriteFixtureVehicle()
    await login(page, manager)
    await page.goto('/maintenance')
    await expect(page.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible()

    scheduleTitle = `E2E Maintenance ${Date.now()}`
    updatedScheduleTitle = `${scheduleTitle} Updated`
    const completionDate = isoDate(0)
    const expectedNextDueDate = addDays(completionDate, 30)
    await page.getByRole('button', { name: 'Create schedule' }).first().click()
    const createDialog = page.getByRole('dialog', { name: 'Create maintenance schedule' })
    await createDialog.getByRole('button', { name: 'Create schedule' }).click()
    await expect(createDialog.getByText('Vehicle is required')).toBeVisible()
    await expect(createDialog.getByText('Maintenance code is required')).toBeVisible()
    await expect(createDialog.getByText('Title is required')).toBeVisible()
    await expect(createDialog.getByLabel('Vehicle')).toHaveAttribute('aria-describedby', 'maintenance-vehicle-error')

    await selectVehicleByPlate(createDialog, vehiclePlate)
    await createDialog.getByLabel('Maintenance code').fill(`E2E_${Date.now()}`)
    await createDialog.getByLabel('Title').fill(scheduleTitle)
    await createDialog.getByLabel('Repeat every (days)').fill('30')
    await createDialog.getByLabel('Next due date').fill(isoDate(-1))
    const createResponse = page.waitForResponse((response) =>
      response.url().endsWith('/api/maintenance/schedules') && response.request().method() === 'POST',
    )
    await createDialog.getByRole('button', { name: 'Create schedule' }).click()
    const createdResponse = await createResponse
    expect(createdResponse.status()).toBe(201)
    const created = await createdResponse.json()
    scheduleId = created.id
    expect(created.status).toBe('OVERDUE')
    await expect(scheduleCard(page, scheduleTitle)).toContainText('Overdue')

    const unreadBeforeCompletionResponse = page.waitForResponse((response) =>
      response.url().includes('/api/alerts/unread-count') && response.status() === 200,
    )
    await page.getByRole('link', { name: 'Alerts', exact: true }).click()
    const unreadBeforeCompletion = (await (await unreadBeforeCompletionResponse).json()).unreadCount
    await expect(page.getByText(new RegExp(scheduleTitle))).toBeVisible()
    await page.getByRole('link', { name: 'Maintenance', exact: true }).click()

    await scheduleCard(page, scheduleTitle).getByRole('button', { name: 'Edit' }).click()
    const editDialog = page.getByRole('dialog', { name: 'Edit maintenance schedule' })
    const secondContext = await browser.newContext()
    const secondPage = await secondContext.newPage()
    const assertSecondPageRuntimeClean = monitorRuntime(secondPage, [409])
    await login(secondPage, manager)
    await secondPage.goto('/maintenance')
    await scheduleCard(secondPage, scheduleTitle).getByRole('button', { name: 'Edit' }).click()
    const staleDialog = secondPage.getByRole('dialog', { name: 'Edit maintenance schedule' })

    await editDialog.getByLabel('Title').fill(updatedScheduleTitle)
    await editDialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(scheduleCard(page, updatedScheduleTitle)).toBeVisible()
    await staleDialog.getByLabel('Title').fill(`${scheduleTitle} Stale`)
    const conflictResponse = secondPage.waitForResponse((response) =>
      response.url().includes(`/api/maintenance/schedules/${scheduleId}`) && response.status() === 409,
    )
    await staleDialog.getByRole('button', { name: 'Save changes' }).click()
    expect((await conflictResponse).status()).toBe(409)
    await expect(staleDialog.getByText('The schedule changed on the server')).toBeVisible()
    assertSecondPageRuntimeClean()
    await secondContext.close()

    await scheduleCard(page, updatedScheduleTitle).getByRole('button', { name: 'Complete' }).click()
    const completionDialog = page.getByRole('dialog', { name: 'Record maintenance completion' })
    await completionDialog.getByLabel('Service date').fill(isoDate(1))
    await completionDialog.getByRole('button', { name: 'Record completion' }).click()
    await expect(completionDialog.getByText('Service date cannot be in the future')).toBeVisible()
    await completionDialog.getByLabel('Service date').fill(completionDate)
    await completionDialog.getByLabel('Service cost').fill('1250.50')
    await completionDialog.getByLabel('Provider').fill('FleetWise E2E Service Center')
    await completionDialog.getByLabel('Notes').fill('Disposable browser regression record')
    const completionResponse = page.waitForResponse((response) =>
      response.url().includes(`/api/maintenance/schedules/${scheduleId}/completions`) &&
      response.request().method() === 'POST',
    )
    await completionDialog.getByRole('button', { name: 'Record completion' }).click()
    const completedResponse = await completionResponse
    expect(completedResponse.status()).toBe(200)
    expect((await completedResponse.json()).schedule.nextDueDate).toBe(expectedNextDueDate)

    await scheduleCard(page, updatedScheduleTitle).getByRole('button', { name: 'Details & history' }).click()
    const historyDialog = page.getByRole('dialog', { name: 'Schedule details and service history' })
    await expect(historyDialog.getByText('FleetWise E2E Service Center')).toBeVisible()
    await expect(historyDialog.getByText('Disposable browser regression record')).toBeVisible()
    await historyDialog.getByRole('button', { name: 'Close' }).click()

    const unreadAfterCompletionResponse = page.waitForResponse((response) =>
      response.url().includes('/api/alerts/unread-count') && response.status() === 200,
    )
    await page.getByRole('link', { name: 'Alerts', exact: true }).click()
    const unreadAfterCompletion = (await (await unreadAfterCompletionResponse).json()).unreadCount
    expect(unreadAfterCompletion).toBe(unreadBeforeCompletion - 1)
    assertRuntimeClean()
  })

  test('assigned driver is read-only, other driver is isolated, and logout clears manager data', async ({ page }) => {
    const assertRuntimeClean = monitorRuntime(page, [404])
    const manager = account('MANAGER')
    await login(page, manager)
    await page.goto('/maintenance')
    await expect(page.getByText(updatedScheduleTitle, { exact: true })).toBeVisible()
    await logout(page)

    await login(page, account('ASSIGNED_DRIVER'))
    await page.goto('/maintenance')
    const assignedCard = scheduleCard(page, updatedScheduleTitle)
    await expect(assignedCard).toBeVisible()
    await expect(page.getByRole('button', { name: 'Create schedule' })).toHaveCount(0)
    await expect(assignedCard.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expect(assignedCard.getByRole('button', { name: 'Complete' })).toHaveCount(0)
    await assignedCard.getByRole('button', { name: 'Details & history' }).click()
    await expect(page.getByRole('dialog', { name: 'Schedule details and service history' })
      .getByText('FleetWise E2E Service Center')).toBeVisible()
    await page.getByRole('dialog', { name: 'Schedule details and service history' })
      .getByRole('button', { name: 'Close' }).click()
    await logout(page)

    await login(page, account('OTHER_DRIVER'))
    await page.goto('/maintenance')
    await expect(page.getByText(updatedScheduleTitle, { exact: true })).toHaveCount(0)
    const status = await page.evaluate(async ({ apiUrl, id }) => {
      const token = localStorage.getItem('FLEETWISE_TOKEN')
      const response = await fetch(`${apiUrl}/api/maintenance/schedules/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return response.status
    }, { apiUrl: apiBaseUrl(), id: scheduleId })
    expect(status).toBe(404)
    assertRuntimeClean()
  })
})
