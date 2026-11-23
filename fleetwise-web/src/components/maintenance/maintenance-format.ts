import type { MaintenanceStatus } from '@/types/api'

const STATUS_LABELS: Record<MaintenanceStatus, string> = {
  UPCOMING: 'Upcoming',
  DUE_SOON: 'Due Soon',
  DUE: 'Due',
  OVERDUE: 'Overdue',
  UNKNOWN: 'Unknown',
}

export function formatMaintenanceStatus(status: MaintenanceStatus) {
  return STATUS_LABELS[status]
}

export function formatKilometers(value: number | null) {
  return value == null ? 'Not configured' : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} km`
}

export function formatDate(value: string | null) {
  if (!value) {
    return 'Not configured'
  }
  return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`))
}
