import { AlertTriangle, CalendarDays, CircleHelp, Gauge, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatKilometers, formatMaintenanceStatus } from '@/components/maintenance/maintenance-format'
import { cn } from '@/lib/utils'
import type {
  MaintenanceStatus,
  OdometerDataQuality,
  OdometerSnapshotResponse,
  OdometerSource,
} from '@/types/api'

const STATUS_CLASSES: Record<MaintenanceStatus, string> = {
  UPCOMING: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  DUE_SOON: 'border-amber-200 bg-amber-50 text-amber-900',
  DUE: 'border-orange-200 bg-orange-50 text-orange-900',
  OVERDUE: 'border-red-200 bg-red-50 text-red-800',
  UNKNOWN: 'border-slate-200 bg-slate-100 text-slate-700',
}

const SOURCE_LABELS: Record<OdometerSource, string> = {
  PRIVILEGED_SERVICE: 'Recorded during maintenance',
  REPORTED_FUEL_LOG: 'Driver-reported fuel log',
  NONE: 'No reading available',
}

const QUALITY_LABELS: Record<OdometerDataQuality, string> = {
  RELIABLE: 'Usable observation',
  STALE: 'Outdated observation',
  REGRESSION: 'Mileage inconsistency',
  INCONSISTENT: 'Conflicting observations',
  NO_DATA: 'No usable reading',
}

const QUALITY_EXPLANATIONS: Record<OdometerDataQuality, string | null> = {
  RELIABLE: null,
  STALE: 'This reading may not represent the vehicle’s current mileage.',
  REGRESSION: 'A newer reading is lower than an earlier observation.',
  INCONSISTENT: 'Multiple observations conflict for the same period.',
  NO_DATA: 'Mileage status cannot be established from available observations.',
}

export function MaintenanceStatusBadge({
  status,
  className,
}: {
  status: MaintenanceStatus
  className?: string
}) {
  return (
    <Badge variant="outline" className={cn(STATUS_CLASSES[status], className)}>
      {status === 'UNKNOWN' ? <CircleHelp className="mr-1 h-3 w-3" aria-hidden="true" /> : null}
      {status === 'OVERDUE' ? <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" /> : null}
      {formatMaintenanceStatus(status)}
    </Badge>
  )
}

export function StatusDimension({
  label,
  status,
  kind,
}: {
  label: string
  status: MaintenanceStatus
  kind: 'date' | 'mileage'
}) {
  const Icon = kind === 'date' ? CalendarDays : Gauge
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/70 px-3 py-2">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </span>
      <MaintenanceStatusBadge status={status} />
    </div>
  )
}

export function OdometerSummary({ odometer }: { odometer: OdometerSnapshotResponse }) {
  const qualityExplanation = QUALITY_EXPLANATIONS[odometer.dataQuality]
  const isCaution = odometer.dataQuality !== 'RELIABLE'

  return (
    <section
      className={cn(
        'rounded-xl border p-3',
        isCaution ? 'border-amber-200 bg-amber-50/70' : 'border-teal-200 bg-teal-50/60',
      )}
      aria-label="Odometer observation"
    >
      <div className="flex items-start gap-3">
        {isCaution ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        ) : (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
        )}
        <div className="min-w-0 space-y-1">
          <p className="font-medium">
            {odometer.valueKm == null ? 'No odometer reading' : formatKilometers(odometer.valueKm)}
          </p>
          <p className="text-xs text-muted-foreground">
            {`${SOURCE_LABELS[odometer.source]}${odometer.observationDate ? ` · observed ${formatDate(odometer.observationDate)}` : ''}`}
          </p>
          <p className="text-xs font-medium">{`Data quality: ${QUALITY_LABELS[odometer.dataQuality]}`}</p>
          {qualityExplanation ? <p className="text-xs text-muted-foreground">{qualityExplanation}</p> : null}
        </div>
      </div>
    </section>
  )
}
