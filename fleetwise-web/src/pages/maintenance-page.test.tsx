import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MaintenancePage } from '@/pages/maintenance-page'
import {
  accessibleVehiclesRequest,
  completeMaintenanceScheduleRequest,
  createMaintenanceScheduleRequest,
  maintenanceHistoryRequest,
  maintenanceScheduleRequest,
  maintenanceSchedulesRequest,
  parseApiError,
  setMaintenanceActivationRequest,
  updateMaintenanceScheduleRequest,
} from '@/lib/api'
import { notifyApiError, notifyError, notifySuccess } from '@/lib/notify'
import { useAuth } from '@/providers/auth-provider'
import type { ApiErrorResponse, MaintenanceScheduleResponse, VehicleResponse } from '@/types/api'

vi.mock('@/providers/auth-provider', () => ({ useAuth: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notifyApiError: vi.fn(), notifyError: vi.fn(), notifySuccess: vi.fn() }))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...actual,
    accessibleVehiclesRequest: vi.fn(),
    maintenanceSchedulesRequest: vi.fn(),
    maintenanceScheduleRequest: vi.fn(),
    maintenanceHistoryRequest: vi.fn(),
    createMaintenanceScheduleRequest: vi.fn(),
    updateMaintenanceScheduleRequest: vi.fn(),
    setMaintenanceActivationRequest: vi.fn(),
    completeMaintenanceScheduleRequest: vi.fn(),
    parseApiError: vi.fn(),
  }
})

const mockedUseAuth = vi.mocked(useAuth)
const mockedVehicles = vi.mocked(accessibleVehiclesRequest)
const mockedSchedules = vi.mocked(maintenanceSchedulesRequest)
const mockedSchedule = vi.mocked(maintenanceScheduleRequest)
const mockedHistory = vi.mocked(maintenanceHistoryRequest)
const mockedCreate = vi.mocked(createMaintenanceScheduleRequest)
const mockedUpdate = vi.mocked(updateMaintenanceScheduleRequest)
const mockedActivation = vi.mocked(setMaintenanceActivationRequest)
const mockedCompletion = vi.mocked(completeMaintenanceScheduleRequest)
const mockedParseError = vi.mocked(parseApiError)
const mockedNotifyApiError = vi.mocked(notifyApiError)
const mockedNotifyError = vi.mocked(notifyError)
const mockedNotifySuccess = vi.mocked(notifySuccess)

const vehicle: VehicleResponse = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  plateNumber: 'ABC-123',
  make: 'Toyota',
  model: 'Corolla',
  year: 2024,
  fuelType: 'GASOLINE_91',
  tankCapacityLiters: 50,
  epaVehicleId: null,
  combinedMpg: null,
  cityMpg: null,
  highwayMpg: null,
  assignedDriverId: '550e8400-e29b-41d4-a716-446655440002',
  createdAt: '2026-11-20T08:00:00Z',
}

function schedule(overrides: Partial<MaintenanceScheduleResponse> = {}): MaintenanceScheduleResponse {
  return {
    id: '550e8400-e29b-41d4-a716-446655440010',
    vehicleId: vehicle.id,
    maintenanceCode: 'OIL_CHANGE',
    title: 'Engine oil',
    intervalDays: 180,
    intervalKm: null,
    nextDueDate: '2026-11-22',
    nextDueOdometerKm: null,
    dueSoonDays: 30,
    dueSoonKm: 1000,
    active: true,
    version: 4,
    createdBy: '550e8400-e29b-41d4-a716-446655440099',
    createdAt: '2026-11-20T08:00:00Z',
    updatedAt: '2026-11-20T08:00:00Z',
    status: 'DUE',
    dateStatus: 'DUE',
    mileageStatus: 'UNKNOWN',
    odometer: {
      valueKm: 52100,
      observationDate: '2026-11-20',
      source: 'REPORTED_FUEL_LOG',
      dataQuality: 'STALE',
    },
    ...overrides,
  }
}

function auth(role: 'ADMIN' | 'FLEET_MANAGER' | 'DRIVER') {
  mockedUseAuth.mockReturnValue({
    isAuthenticated: true,
    isBootstrapping: false,
    user: {
      status: 'authenticated',
      email: `${role.toLowerCase()}@fleetwise.test`,
      role,
      userId: role === 'DRIVER' ? '550e8400-e29b-41d4-a716-446655440002' : '550e8400-e29b-41d4-a716-446655440099',
    },
    login: vi.fn(),
    logout: vi.fn(),
    error: null,
    clearError: vi.fn(),
  })
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return {
    queryClient,
    ...render(<QueryClientProvider client={queryClient}><MaintenancePage /></QueryClientProvider>),
  }
}

describe('MaintenancePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth('FLEET_MANAGER')
    mockedVehicles.mockResolvedValue([vehicle])
    mockedSchedules.mockResolvedValue([schedule()])
    mockedSchedule.mockResolvedValue(schedule())
    mockedHistory.mockResolvedValue([])
    mockedParseError.mockImplementation((error) => error as ApiErrorResponse)
  })

  it('shows an announced loading state while authorized data is pending', () => {
    mockedVehicles.mockReturnValue(new Promise(() => undefined))
    mockedSchedules.mockReturnValue(new Promise(() => undefined))
    renderPage()
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument()
  })

  it('shows management controls to ADMIN', async () => {
    auth('ADMIN')
    renderPage()
    expect(await screen.findByRole('button', { name: 'Create schedule' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })

  it('renders manager controls, separate status dimensions, summary, and odometer provenance', async () => {
    mockedSchedules.mockResolvedValue([
      schedule(),
      schedule({ id: '550e8400-e29b-41d4-a716-446655440011', status: 'OVERDUE', dateStatus: 'OVERDUE' }),
      schedule({ id: '550e8400-e29b-41d4-a716-446655440012', status: 'DUE_SOON', dateStatus: 'DUE_SOON' }),
    ])
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: 'Maintenance' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Filters' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2, name: 'Engine oil' })).toHaveLength(3)
    expect(screen.queryByRole('region', { name: 'Odometer observation' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create schedule' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(3)
    expect(screen.getAllByText(/Driver-reported fuel log/)).toHaveLength(3)
    expect(screen.getAllByText('Mileage status')).toHaveLength(3)
    const summary = screen.getByRole('region', { name: 'Maintenance summary' })
    expect(within(summary).getByText('Overdue')).toBeInTheDocument()
    expect(within(summary).getByText('Unknown mileage/status')).toBeInTheDocument()
  })

  it('keeps the DRIVER view read-only and scopes list, detail, and history queries to driver identity', async () => {
    auth('DRIVER')
    const { queryClient } = renderPage()

    expect(await screen.findByText('Engine oil')).toBeInTheDocument()
    expect(mockedVehicles).toHaveBeenCalledWith('DRIVER')
    expect(screen.queryByRole('button', { name: 'Create schedule' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Complete' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Details & history' }))
    expect(await screen.findByText('No service history')).toBeInTheDocument()
    expect(queryClient.getQueryData([
      'maintenance',
      'schedule',
      schedule().id,
      'DRIVER',
      '550e8400-e29b-41d4-a716-446655440002',
    ])).toEqual(schedule())
    expect(queryClient.getQueryData([
      'maintenance',
      'history',
      schedule().id,
      'DRIVER',
      '550e8400-e29b-41d4-a716-446655440002',
    ])).toEqual([])
  })

  it('does not execute maintenance queries without an authenticated identity', async () => {
    mockedUseAuth.mockReturnValue({
      isAuthenticated: false,
      isBootstrapping: false,
      user: null,
      login: vi.fn(),
      logout: vi.fn(),
      error: null,
      clearError: vi.fn(),
    })

    renderPage()
    expect(await screen.findByRole('heading', { name: 'Maintenance' })).toBeInTheDocument()
    expect(mockedVehicles).not.toHaveBeenCalled()
    expect(mockedSchedules).not.toHaveBeenCalled()
    expect(mockedSchedule).not.toHaveBeenCalled()
    expect(mockedHistory).not.toHaveBeenCalled()
  })

  it('supports vehicle, overall-status, and active-state filters', async () => {
    renderPage()
    const user = userEvent.setup()
    await screen.findByText('Engine oil')
    await user.selectOptions(screen.getByLabelText('Overall status'), 'OVERDUE')
    expect(screen.getByText('No schedules match these filters')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Vehicle'), vehicle.id)
    await waitFor(() => expect(mockedSchedules).toHaveBeenLastCalledWith(expect.objectContaining({ vehicleId: vehicle.id })))
    await user.selectOptions(screen.getByLabelText('Monitoring state'), 'INACTIVE')
    await waitFor(() => expect(mockedSchedules).toHaveBeenLastCalledWith(expect.objectContaining({
      vehicleId: vehicle.id,
      active: false,
    })))
  })

  it('renders backend authorization errors and driver no-assignment empty state', async () => {
    mockedSchedules.mockRejectedValueOnce({ status: 403, message: 'Access denied' })
    const { unmount } = renderPage()
    expect(await screen.findByText('Unable to load maintenance')).toBeInTheDocument()
    expect(screen.getByText('Access denied')).toBeInTheDocument()
    unmount()

    auth('DRIVER')
    mockedVehicles.mockResolvedValue([])
    mockedSchedules.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText(/No vehicles are currently assigned to you/)).toBeInTheDocument()
    expect(screen.getByText('No maintenance schedules')).toBeInTheDocument()
  })

  it('creates a schedule and refreshes visible data only after API success', async () => {
    mockedCreate.mockResolvedValue(schedule())
    renderPage()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Create schedule' }))
    await user.selectOptions(screen.getByLabelText('Vehicle', { selector: '#maintenance-vehicle' }), vehicle.id)
    await user.type(screen.getByLabelText('Maintenance code'), 'OIL_CHANGE')
    await user.type(screen.getByLabelText('Title'), 'Engine oil')
    await user.type(screen.getByLabelText('Repeat every (days)'), '180')
    fireEvent.change(screen.getByLabelText('Next due date'), { target: { value: '2027-05-20' } })
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))

    await waitFor(() => expect(mockedCreate.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      vehicleId: vehicle.id,
      intervalDays: 180,
      nextDueDate: '2027-05-20',
    })))
    expect(mockedNotifySuccess).toHaveBeenCalledWith('Maintenance schedule created.')
  })

  it('preserves the edit draft, compares latest server values, and retries explicitly with the latest version', async () => {
    const latest = schedule({ version: 5, title: 'Latest engine oil', dueSoonDays: 14, dueSoonKm: 500 })
    mockedSchedule.mockResolvedValueOnce(schedule()).mockResolvedValueOnce(latest)
    mockedUpdate
      .mockRejectedValueOnce({ status: 409, message: 'Resource was modified concurrently' })
      .mockResolvedValueOnce(schedule({ version: 6, title: 'Changed title', dueSoonDays: 21 }))
    renderPage()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), 'Changed title')
    await user.clear(screen.getByLabelText('Due-soon window (days)'))
    await user.type(screen.getByLabelText('Due-soon window (days)'), '21')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith(schedule().id, expect.objectContaining({ version: 4 })))
    expect(screen.getByLabelText('Title')).toHaveValue('Changed title')
    expect(screen.getByLabelText('Due-soon window (days)')).toHaveValue(21)
    expect(await screen.findByText('The schedule changed on the server')).toBeInTheDocument()
    expect(screen.getByText('Latest engine oil')).toBeInTheDocument()
    expect(screen.getByText('Latest due-soon days')).toBeInTheDocument()
    expect(screen.getByText('14')).toBeInTheDocument()
    expect(mockedNotifyError).toHaveBeenCalledWith(expect.stringContaining('draft was preserved'))
    expect(mockedUpdate).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledTimes(2))
    expect(mockedUpdate).toHaveBeenLastCalledWith(schedule().id, expect.objectContaining({
      version: 5,
      title: 'Changed title',
      dueSoonDays: 21,
    }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit maintenance schedule' })).not.toBeInTheDocument())
    expect(mockedNotifySuccess).toHaveBeenCalledWith('Maintenance schedule updated.')
  })

  it('discards a conflicted draft only when the user closes the dialog and reopens from fresh server state', async () => {
    const latest = schedule({ version: 5, title: 'Latest engine oil' })
    mockedSchedule
      .mockResolvedValueOnce(schedule())
      .mockResolvedValueOnce(latest)
      .mockResolvedValueOnce(latest)
    mockedUpdate.mockRejectedValueOnce({ status: 409, message: 'Resource was modified concurrently' })
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), 'Draft to discard')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByDisplayValue('Draft to discard')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByDisplayValue('Latest engine oil')).toBeInTheDocument()
    expect(screen.queryByText('The schedule changed on the server')).not.toBeInTheDocument()
  })

  it('refreshes current state after activation or completion conflicts without claiming success', async () => {
    mockedActivation.mockRejectedValueOnce({ status: 409, message: 'Resource was modified concurrently' })
    mockedCompletion.mockRejectedValueOnce({ status: 409, message: 'Resource was modified concurrently' })
    renderPage()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Deactivate' }))
    await user.click(screen.getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(mockedNotifyError).toHaveBeenCalledWith(expect.stringContaining('latest state')))

    await user.click(screen.getByRole('button', { name: 'Complete' }))
    fireEvent.change(screen.getByLabelText('Service date'), { target: { value: '2026-11-21' } })
    await user.click(screen.getByRole('button', { name: 'Record completion' }))
    await waitFor(() => expect(mockedNotifyError).toHaveBeenCalledWith(expect.stringContaining('latest history')))
    expect(mockedNotifySuccess).not.toHaveBeenCalledWith('Maintenance completion recorded.')
  })

  it('records completion and displays populated and empty read-only history', async () => {
    mockedCompletion.mockResolvedValue({
      schedule: schedule({ version: 5, nextDueDate: '2027-05-20' }),
      serviceRecord: {
        id: '550e8400-e29b-41d4-a716-446655440020',
        scheduleId: schedule().id,
        serviceDate: '2026-11-21',
        odometerKm: null,
        serviceCost: 2500,
        provider: 'FleetWise Service Center',
        notes: 'Oil and filter replaced',
        completedBy: '550e8400-e29b-41d4-a716-446655440099',
        createdAt: '2026-11-21T08:00:00Z',
      },
    })
    mockedHistory.mockResolvedValueOnce([{
      id: '550e8400-e29b-41d4-a716-446655440020',
      scheduleId: schedule().id,
      serviceDate: '2026-11-21',
      odometerKm: null,
      serviceCost: 2500,
      provider: 'FleetWise Service Center',
      notes: 'Oil and filter replaced',
      completedBy: '550e8400-e29b-41d4-a716-446655440099',
      createdAt: '2026-11-21T08:00:00Z',
    }])
    const { queryClient } = renderPage()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Complete' }))
    fireEvent.change(screen.getByLabelText('Service date'), { target: { value: '2026-11-21' } })
    await user.click(screen.getByRole('button', { name: 'Record completion' }))
    await waitFor(() => expect(mockedCompletion).toHaveBeenCalledWith(schedule().id, expect.objectContaining({
      version: 4,
      odometerKm: null,
    })))
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['maintenance', 'history', schedule().id] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['alerts'] })

    await user.click(screen.getByRole('button', { name: 'Details & history' }))
    expect(await screen.findByText('Provider: FleetWise Service Center')).toBeInTheDocument()
    expect(screen.getByText('Oil and filter replaced')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete|edit service/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    mockedHistory.mockResolvedValue([])
    queryClient.removeQueries({ queryKey: ['maintenance', 'history', schedule().id] })
    await user.click(screen.getByRole('button', { name: 'Details & history' }))
    expect(await screen.findByText('No service history')).toBeInTheDocument()
  })

  it('preserves form input and reports backend validation failure', async () => {
    mockedCreate.mockRejectedValue({
      status: 400,
      message: 'Validation failed',
      fieldErrors: { title: 'Title is invalid' },
    })
    renderPage()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Create schedule' }))
    await user.selectOptions(screen.getByLabelText('Vehicle', { selector: '#maintenance-vehicle' }), vehicle.id)
    await user.type(screen.getByLabelText('Maintenance code'), 'OIL_CHANGE')
    await user.type(screen.getByLabelText('Title'), 'Engine oil')
    await user.type(screen.getByLabelText('Repeat every (days)'), '180')
    fireEvent.change(screen.getByLabelText('Next due date'), { target: { value: '2027-05-20' } })
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))

    expect(await screen.findByText('Title is invalid')).toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('Engine oil')
    expect(mockedNotifyApiError).toHaveBeenCalled()
  })
})
