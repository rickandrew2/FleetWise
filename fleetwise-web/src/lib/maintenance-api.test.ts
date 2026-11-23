import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  interceptors: {
    request: { use: vi.fn() },
    response: { use: vi.fn() },
  },
}))

vi.mock('axios', () => ({
  default: {
    create: vi.fn(() => apiMock),
    isAxiosError: vi.fn(() => false),
  },
  AxiosError: class AxiosError extends Error {},
}))

import {
  completeMaintenanceScheduleRequest,
  createMaintenanceScheduleRequest,
  maintenanceHistoryRequest,
  maintenanceScheduleRequest,
  maintenanceSchedulesRequest,
  setMaintenanceActivationRequest,
  updateMaintenanceScheduleRequest,
} from '@/lib/api'
import type { MaintenanceScheduleResponse } from '@/types/api'

const schedule: MaintenanceScheduleResponse = {
  id: '550e8400-e29b-41d4-a716-446655440010',
  vehicleId: '550e8400-e29b-41d4-a716-446655440001',
  maintenanceCode: 'OIL_CHANGE',
  title: 'Engine oil',
  intervalDays: 180,
  intervalKm: null,
  nextDueDate: '2027-05-20',
  nextDueOdometerKm: null,
  dueSoonDays: 30,
  dueSoonKm: 1000,
  active: true,
  version: 3,
  createdBy: '550e8400-e29b-41d4-a716-446655440099',
  createdAt: '2026-11-20T08:00:00Z',
  updatedAt: '2026-11-20T08:00:00Z',
  status: 'UPCOMING',
  dateStatus: 'UPCOMING',
  mileageStatus: 'UNKNOWN',
  odometer: { valueKm: null, observationDate: null, source: 'NONE', dataQuality: 'NO_DATA' },
}

describe('maintenance API contract', () => {
  beforeEach(() => vi.clearAllMocks())

  it('uses every backend endpoint and preserves versioned payloads', async () => {
    apiMock.get.mockResolvedValueOnce({ data: [schedule] })
    await maintenanceSchedulesRequest({ vehicleId: schedule.vehicleId, active: false })
    expect(apiMock.get).toHaveBeenLastCalledWith('/api/maintenance/schedules', {
      params: { vehicleId: schedule.vehicleId, active: false },
    })

    apiMock.get.mockResolvedValueOnce({ data: schedule })
    await maintenanceScheduleRequest(schedule.id)
    expect(apiMock.get).toHaveBeenLastCalledWith(`/api/maintenance/schedules/${schedule.id}`)

    apiMock.get.mockResolvedValueOnce({ data: [] })
    await maintenanceHistoryRequest(schedule.id)
    expect(apiMock.get).toHaveBeenLastCalledWith(`/api/maintenance/schedules/${schedule.id}/history`)

    const createPayload = {
      vehicleId: schedule.vehicleId,
      maintenanceCode: 'OIL_CHANGE',
      title: 'Engine oil',
      intervalDays: 180,
      intervalKm: null,
      nextDueDate: '2027-05-20',
      nextDueOdometerKm: null,
      dueSoonDays: 30,
      dueSoonKm: 1000,
      active: true,
    }
    apiMock.post.mockResolvedValueOnce({ data: schedule })
    await createMaintenanceScheduleRequest(createPayload)
    expect(apiMock.post).toHaveBeenLastCalledWith('/api/maintenance/schedules', createPayload)

    const safeUpdatePayload = {
      version: 3,
      title: 'Engine oil',
      intervalDays: 180,
      intervalKm: null,
      nextDueDate: '2027-05-20',
      nextDueOdometerKm: null,
      dueSoonDays: 30,
      dueSoonKm: 1000,
    }
    apiMock.put.mockResolvedValueOnce({ data: schedule })
    await updateMaintenanceScheduleRequest(schedule.id, safeUpdatePayload)
    expect(apiMock.put).toHaveBeenLastCalledWith(`/api/maintenance/schedules/${schedule.id}`, safeUpdatePayload)

    apiMock.put.mockResolvedValueOnce({ data: { ...schedule, active: false } })
    await setMaintenanceActivationRequest(schedule.id, { version: 3, active: false })
    expect(apiMock.put).toHaveBeenLastCalledWith(`/api/maintenance/schedules/${schedule.id}/activation`, {
      version: 3,
      active: false,
    })

    const completionPayload = {
      version: 3,
      serviceDate: '2026-11-21',
      odometerKm: null,
      serviceCost: 2500,
      provider: 'FleetWise Service Center',
      notes: null,
    }
    const serviceRecord = {
      id: '550e8400-e29b-41d4-a716-446655440020',
      scheduleId: schedule.id,
      serviceDate: '2026-11-21',
      odometerKm: null,
      serviceCost: 2500,
      provider: 'FleetWise Service Center',
      notes: null,
      completedBy: '550e8400-e29b-41d4-a716-446655440099',
      createdAt: '2026-11-21T08:00:00Z',
    }
    apiMock.post.mockResolvedValueOnce({ data: { schedule, serviceRecord } })
    await completeMaintenanceScheduleRequest(schedule.id, completionPayload)
    expect(apiMock.post).toHaveBeenLastCalledWith(
      `/api/maintenance/schedules/${schedule.id}/completions`,
      completionPayload,
    )
  })
})
