import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MaintenanceScheduleForm } from '@/components/maintenance/maintenance-schedule-form'
import type { MaintenanceScheduleResponse, VehicleResponse } from '@/types/api'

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
  assignedDriverId: null,
  createdAt: '2026-11-20T08:00:00Z',
}

const schedule: MaintenanceScheduleResponse = {
  id: '550e8400-e29b-41d4-a716-446655440010',
  vehicleId: vehicle.id,
  maintenanceCode: 'OIL_CHANGE',
  title: 'Engine oil',
  intervalDays: 180,
  intervalKm: 5000,
  nextDueDate: '2027-05-20',
  nextDueOdometerKm: 55000,
  dueSoonDays: 30,
  dueSoonKm: 1000,
  active: true,
  version: 7,
  createdBy: '550e8400-e29b-41d4-a716-446655440099',
  createdAt: '2026-11-20T08:00:00Z',
  updatedAt: '2026-11-20T08:00:00Z',
  status: 'UPCOMING',
  dateStatus: 'UPCOMING',
  mileageStatus: 'UPCOMING',
  odometer: {
    valueKm: 50000,
    observationDate: '2026-11-20',
    source: 'PRIVILEGED_SERVICE',
    dataQuality: 'RELIABLE',
  },
}

async function fillCommonCreateFields(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText('Vehicle'), vehicle.id)
  await user.type(screen.getByLabelText('Maintenance code'), 'OIL_CHANGE')
  await user.type(screen.getByLabelText('Title'), 'Engine oil')
}

describe('MaintenanceScheduleForm', () => {
  it('submits a valid date-only schedule with nullable mileage fields', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await fillCommonCreateFields(user)
    await user.type(screen.getByLabelText('Repeat every (days)'), '180')
    await user.type(screen.getByLabelText('Next due date'), '2027-05-20')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      intervalDays: 180,
      nextDueDate: '2027-05-20',
      intervalKm: null,
      nextDueOdometerKm: null,
    })))
  })

  it('submits valid mileage-only and combined recurrence payloads', async () => {
    const mileageSubmit = vi.fn().mockResolvedValue(null)
    const { unmount } = render(
      <MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={mileageSubmit} />,
    )
    let user = userEvent.setup()
    await fillCommonCreateFields(user)
    await user.type(screen.getByLabelText('Repeat every (km)'), '5000')
    await user.type(screen.getByLabelText('Next due odometer (km)'), '55000')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    await waitFor(() => expect(mileageSubmit).toHaveBeenCalledWith(expect.objectContaining({
      intervalDays: null,
      nextDueDate: null,
      intervalKm: 5000,
      nextDueOdometerKm: 55000,
    })))

    unmount()
    const combinedSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={combinedSubmit} />)
    user = userEvent.setup()
    await fillCommonCreateFields(user)
    await user.type(screen.getByLabelText('Repeat every (days)'), '180')
    await user.type(screen.getByLabelText('Next due date'), '2027-05-20')
    await user.type(screen.getByLabelText('Repeat every (km)'), '5000')
    await user.type(screen.getByLabelText('Next due odometer (km)'), '55000')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    await waitFor(() => expect(combinedSubmit).toHaveBeenCalledWith(expect.objectContaining({
      intervalDays: 180,
      intervalKm: 5000,
    })))
  })

  it('rejects missing and mismatched recurrence dimensions', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await fillCommonCreateFields(user)
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    expect(await screen.findByText('Configure a date or mileage recurrence')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Repeat every (days)'), '180')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    expect(await screen.findByText('Date interval and next due date are required together')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    const nextDueDate = screen.getByLabelText('Next due date')
    const nextDueDateError = screen.getByText('Date interval and next due date are required together')
    expect(nextDueDate).toHaveAttribute('aria-invalid', 'true')
    expect(nextDueDate).toHaveAttribute('aria-describedby', 'maintenance-next-date-error')
    expect(nextDueDateError).toHaveAttribute('id', 'maintenance-next-date-error')
  })

  it('rejects fractional and non-positive day intervals before submission', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await fillCommonCreateFields(user)

    await user.type(screen.getByLabelText('Repeat every (days)'), '1.5')
    await user.type(screen.getByLabelText('Next due date'), '2027-05-20')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    expect(await screen.findByText('Date interval must be a whole number greater than zero')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Repeat every (days)'))
    await user.type(screen.getByLabelText('Repeat every (days)'), '0')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    expect(await screen.findByText('Date interval must be a whole number greater than zero')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Repeat every (days)'))
    await user.type(screen.getByLabelText('Repeat every (days)'), '-1')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    expect(await screen.findByText('Date interval must be a whole number greater than zero')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('requires whole due-soon days while accepting zero and preserving mileage-only schedules', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await fillCommonCreateFields(user)
    await user.type(screen.getByLabelText('Repeat every (km)'), '5000.5')
    await user.type(screen.getByLabelText('Next due odometer (km)'), '55000.25')
    await user.clear(screen.getByLabelText('Due-soon window (days)'))
    await user.type(screen.getByLabelText('Due-soon window (days)'), '1.5')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    expect(await screen.findByText('Due-soon days is required and must be a whole number zero or greater')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Due-soon window (days)'))
    await user.type(screen.getByLabelText('Due-soon window (days)'), '0')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      intervalDays: null,
      intervalKm: 5000.5,
      dueSoonDays: 0,
    })))
  })

  it('maps backend field validation errors without clearing the form', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      status: 400,
      message: 'Validation failed',
      fieldErrors: { maintenanceCode: 'Code already exists' },
    })
    render(<MaintenanceScheduleForm mode="create" vehicles={[vehicle]} isSubmitting={false} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await fillCommonCreateFields(user)
    await user.type(screen.getByLabelText('Repeat every (days)'), '180')
    await user.type(screen.getByLabelText('Next due date'), '2027-05-20')
    await user.click(screen.getByRole('button', { name: 'Create schedule' }))

    expect(await screen.findByText('Code already exists')).toBeInTheDocument()
    const codeInput = screen.getByLabelText('Maintenance code')
    expect(codeInput).toHaveAttribute('aria-invalid', 'true')
    expect(codeInput).toHaveAttribute('aria-describedby', 'maintenance-code-error')
    expect(screen.getByText('Code already exists')).toHaveAttribute('id', 'maintenance-code-error')
    expect(screen.getByLabelText('Title')).toHaveValue('Engine oil')
  })

  it('prepopulates edit values and submits the current optimistic-lock version', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(
      <MaintenanceScheduleForm mode="edit" schedule={schedule} vehicles={[vehicle]} isSubmitting={false} onSubmit={onSubmit} />,
    )
    expect(screen.getByLabelText('Title')).toHaveValue('Engine oil')
    const user = userEvent.setup()
    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), 'Engine oil and filter')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      version: 7,
      title: 'Engine oil and filter',
    })))
  })
})
