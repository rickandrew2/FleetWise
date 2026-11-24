import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MaintenanceCompletionForm } from '@/components/maintenance/maintenance-completion-form'
import type { MaintenanceScheduleResponse } from '@/types/api'

function schedule(intervalKm: number | null): MaintenanceScheduleResponse {
  return {
    id: '550e8400-e29b-41d4-a716-446655440010',
    vehicleId: '550e8400-e29b-41d4-a716-446655440001',
    maintenanceCode: 'OIL_CHANGE',
    title: 'Engine oil',
    intervalDays: 180,
    intervalKm,
    nextDueDate: '2026-11-22',
    nextDueOdometerKm: intervalKm == null ? null : 55000,
    dueSoonDays: 30,
    dueSoonKm: 1000,
    active: true,
    version: 4,
    createdBy: '550e8400-e29b-41d4-a716-446655440099',
    createdAt: '2026-11-20T08:00:00Z',
    updatedAt: '2026-11-20T08:00:00Z',
    status: 'DUE',
    dateStatus: 'DUE',
    mileageStatus: intervalKm == null ? 'UNKNOWN' : 'DUE',
    odometer: {
      valueKm: intervalKm == null ? null : 55000,
      observationDate: intervalKm == null ? null : '2026-11-22',
      source: intervalKm == null ? 'NONE' : 'REPORTED_FUEL_LOG',
      dataQuality: intervalKm == null ? 'NO_DATA' : 'RELIABLE',
    },
  }
}

describe('MaintenanceCompletionForm', () => {
  it('submits date-only completion without an odometer and includes version', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceCompletionForm schedule={schedule(null)} isSubmitting={false} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByLabelText('Service date'), { target: { value: '2026-11-21' } })
    await userEvent.click(screen.getByRole('button', { name: 'Record completion' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      version: 4,
      serviceDate: '2026-11-21',
      odometerKm: null,
    })))
  })

  it('requires an odometer for mileage recurrence', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceCompletionForm schedule={schedule(5000)} isSubmitting={false} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByLabelText('Service date'), { target: { value: '2026-11-21' } })
    await userEvent.click(screen.getByRole('button', { name: 'Record completion' }))

    const error = await screen.findByText('Odometer is required for mileage-based maintenance')
    const odometer = screen.getByLabelText(/Odometer \(km\)/)
    expect(odometer).toHaveAttribute('aria-invalid', 'true')
    expect(odometer).toHaveAttribute('aria-describedby', 'completion-odometer-error')
    expect(error).toHaveAttribute('id', 'completion-odometer-error')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects a future date and negative cost before submission', async () => {
    const onSubmit = vi.fn().mockResolvedValue(null)
    render(<MaintenanceCompletionForm schedule={schedule(null)} isSubmitting={false} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByLabelText('Service date'), { target: { value: '2099-01-01' } })
    fireEvent.change(screen.getByLabelText('Service cost'), { target: { value: '-1' } })
    await userEvent.click(screen.getByRole('button', { name: 'Record completion' }))

    const error = await screen.findByText('Service cost must be zero or greater')
    const cost = screen.getByLabelText('Service cost')
    expect(cost).toHaveAttribute('aria-invalid', 'true')
    expect(cost).toHaveAttribute('aria-describedby', 'completion-cost-error')
    expect(error).toHaveAttribute('id', 'completion-cost-error')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
