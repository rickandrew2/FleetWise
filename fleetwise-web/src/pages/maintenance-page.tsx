import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  CheckCircle2,
  CircleHelp,
  ClipboardList,
  Filter,
  History,
  Pencil,
  Plus,
  Power,
  PowerOff,
  TriangleAlert,
  Wrench,
} from 'lucide-react'
import { MaintenanceCompletionForm } from '@/components/maintenance/maintenance-completion-form'
import { formatDate, formatKilometers } from '@/components/maintenance/maintenance-format'
import {
  MaintenanceStatusBadge,
  OdometerSummary,
  StatusDimension,
} from '@/components/maintenance/maintenance-presenters'
import { MaintenanceScheduleForm } from '@/components/maintenance/maintenance-schedule-form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { PageEmptyState, PageErrorState, PageLoadingState } from '@/components/ui/page-state'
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
import { formatPhpCurrency } from '@/lib/currency'
import { notifyApiError, notifyError, notifySuccess } from '@/lib/notify'
import { useAuth } from '@/providers/auth-provider'
import type {
  ApiErrorResponse,
  MaintenanceActivationRequest,
  MaintenanceCompletionRequest,
  MaintenanceScheduleCreateRequest,
  MaintenanceScheduleFilters,
  MaintenanceScheduleResponse,
  MaintenanceScheduleUpdateRequest,
  MaintenanceStatus,
  VehicleResponse,
} from '@/types/api'

const STATUS_OPTIONS: Array<{ value: MaintenanceStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'DUE', label: 'Due' },
  { value: 'DUE_SOON', label: 'Due Soon' },
  { value: 'UNKNOWN', label: 'Unknown' },
  { value: 'UPCOMING', label: 'Upcoming' },
]

type ActiveFilter = 'ALL' | 'ACTIVE' | 'INACTIVE'
type ScheduleAction = 'edit' | 'complete'
const EMPTY_VEHICLES: VehicleResponse[] = []
const EMPTY_SCHEDULES: MaintenanceScheduleResponse[] = []

function shortId(value: string) {
  return `${value.slice(0, 8)}…`
}

function activeFilterValue(value: ActiveFilter): boolean | undefined {
  if (value === 'ACTIVE') {
    return true
  }
  if (value === 'INACTIVE') {
    return false
  }
  return undefined
}

export function MaintenancePage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [vehicleFilter, setVehicleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<MaintenanceStatus | 'ALL'>('ALL')
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('ALL')
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editSchedule, setEditSchedule] = useState<MaintenanceScheduleResponse | null>(null)
  const [editConflict, setEditConflict] = useState<MaintenanceScheduleResponse | null>(null)
  const [completionSchedule, setCompletionSchedule] = useState<MaintenanceScheduleResponse | null>(null)
  const [activationSchedule, setActivationSchedule] = useState<MaintenanceScheduleResponse | null>(null)
  const [detailScheduleId, setDetailScheduleId] = useState<string | null>(null)

  const canManage = user?.role === 'ADMIN' || user?.role === 'FLEET_MANAGER'
  const listFilters: MaintenanceScheduleFilters = {
    vehicleId: vehicleFilter || undefined,
    active: activeFilterValue(activeFilter),
  }

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles', 'accessible', user?.role, user?.userId],
    queryFn: () => accessibleVehiclesRequest(user!.role),
    enabled: Boolean(user?.role),
  })

  const schedulesQuery = useQuery({
    queryKey: ['maintenance', 'schedules', user?.role, user?.userId, listFilters],
    queryFn: () => maintenanceSchedulesRequest(listFilters),
    enabled: Boolean(user),
  })

  const detailQuery = useQuery({
    queryKey: ['maintenance', 'schedule', detailScheduleId, user?.role, user?.userId],
    queryFn: () => maintenanceScheduleRequest(detailScheduleId!),
    enabled: Boolean(user && detailScheduleId),
    retry: false,
  })

  const historyQuery = useQuery({
    queryKey: ['maintenance', 'history', detailScheduleId, user?.role, user?.userId],
    queryFn: () => maintenanceHistoryRequest(detailScheduleId!),
    enabled: Boolean(user && detailScheduleId),
    retry: false,
  })

  const createMutation = useMutation({ mutationFn: createMaintenanceScheduleRequest })
  const updateMutation = useMutation({
    mutationFn: ({ scheduleId, payload }: { scheduleId: string; payload: MaintenanceScheduleUpdateRequest }) =>
      updateMaintenanceScheduleRequest(scheduleId, payload),
  })
  const activationMutation = useMutation({
    mutationFn: ({ scheduleId, payload }: { scheduleId: string; payload: MaintenanceActivationRequest }) =>
      setMaintenanceActivationRequest(scheduleId, payload),
  })
  const completionMutation = useMutation({
    mutationFn: ({ scheduleId, payload }: { scheduleId: string; payload: MaintenanceCompletionRequest }) =>
      completeMaintenanceScheduleRequest(scheduleId, payload),
  })

  const vehicles = vehiclesQuery.data ?? EMPTY_VEHICLES
  const schedules = schedulesQuery.data ?? EMPTY_SCHEDULES
  const vehicleById = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles],
  )
  const visibleSchedules = useMemo(
    () => statusFilter === 'ALL' ? schedules : schedules.filter((schedule) => schedule.status === statusFilter),
    [schedules, statusFilter],
  )
  const summary = useMemo(() => ({
    overdue: schedules.filter((schedule) => schedule.status === 'OVERDUE').length,
    due: schedules.filter((schedule) => schedule.status === 'DUE').length,
    dueSoon: schedules.filter((schedule) => schedule.status === 'DUE_SOON').length,
    unknown: schedules.filter(
      (schedule) => schedule.status === 'UNKNOWN' || schedule.mileageStatus === 'UNKNOWN',
    ).length,
  }), [schedules])

  async function invalidateScheduleData(scheduleId?: string, includeHistory = false) {
    const tasks: Promise<unknown>[] = [
      queryClient.invalidateQueries({ queryKey: ['maintenance', 'schedules'] }),
      queryClient.invalidateQueries({ queryKey: ['alerts'] }),
      queryClient.invalidateQueries({ queryKey: ['alertUnreadCount'] }),
    ]
    if (scheduleId) {
      tasks.push(queryClient.invalidateQueries({ queryKey: ['maintenance', 'schedule', scheduleId] }))
      if (includeHistory) {
        tasks.push(queryClient.invalidateQueries({ queryKey: ['maintenance', 'history', scheduleId] }))
      }
    }
    await Promise.all(tasks)
  }

  async function loadFreshSchedule(scheduleId: string, action: ScheduleAction) {
    try {
      const latest = await queryClient.fetchQuery({
        queryKey: ['maintenance', 'schedule', scheduleId, user?.role, user?.userId],
        queryFn: () => maintenanceScheduleRequest(scheduleId),
        staleTime: 0,
      })
      if (action === 'edit') {
        setEditConflict(null)
        setEditSchedule(latest)
      } else {
        setCompletionSchedule(latest)
      }
    } catch (error) {
      notifyApiError(parseApiError(error), 'Unable to load the latest schedule.')
    }
  }

  async function submitCreate(payload: MaintenanceScheduleCreateRequest): Promise<ApiErrorResponse | null> {
    try {
      await createMutation.mutateAsync(payload)
      await invalidateScheduleData()
      setIsCreateOpen(false)
      notifySuccess('Maintenance schedule created.')
      return null
    } catch (error) {
      const parsed = parseApiError(error)
      notifyApiError(parsed, 'Unable to create maintenance schedule.')
      return parsed
    }
  }

  async function submitUpdate(payload: MaintenanceScheduleUpdateRequest): Promise<ApiErrorResponse | null> {
    if (!editSchedule) {
      return { message: 'No schedule is selected.' }
    }
    try {
      const updated = await updateMutation.mutateAsync({ scheduleId: editSchedule.id, payload })
      await invalidateScheduleData(updated.id)
      setEditConflict(null)
      setEditSchedule(null)
      notifySuccess('Maintenance schedule updated.')
      return null
    } catch (error) {
      const parsed = parseApiError(error)
      if (parsed.status === 409) {
        try {
          const latest = await queryClient.fetchQuery({
            queryKey: ['maintenance', 'schedule', editSchedule.id, user?.role, user?.userId],
            queryFn: () => maintenanceScheduleRequest(editSchedule.id),
            staleTime: 0,
          })
          setEditConflict(latest)
        } catch {
          await invalidateScheduleData(editSchedule.id)
        }
        notifyError('This schedule changed after you opened it. Your draft was preserved; compare it with the latest server values before retrying.')
      } else {
        notifyApiError(parsed, 'Unable to update maintenance schedule.')
      }
      return parsed
    }
  }

  async function submitCompletion(payload: MaintenanceCompletionRequest): Promise<ApiErrorResponse | null> {
    if (!completionSchedule) {
      return { message: 'No schedule is selected.' }
    }
    try {
      const completed = await completionMutation.mutateAsync({ scheduleId: completionSchedule.id, payload })
      await invalidateScheduleData(completed.schedule.id, true)
      setCompletionSchedule(null)
      notifySuccess('Maintenance completion recorded.')
      return null
    } catch (error) {
      const parsed = parseApiError(error)
      if (parsed.status === 409) {
        await invalidateScheduleData(completionSchedule.id, true)
        notifyError('This schedule changed or the completion already exists. Refresh and review the latest history.')
      } else {
        notifyApiError(parsed, 'Unable to record maintenance completion.')
      }
      return parsed
    }
  }

  async function confirmActivationChange() {
    if (!activationSchedule) {
      return
    }
    try {
      const updated = await activationMutation.mutateAsync({
        scheduleId: activationSchedule.id,
        payload: { version: activationSchedule.version, active: !activationSchedule.active },
      })
      await invalidateScheduleData(updated.id)
      setActivationSchedule(null)
      notifySuccess(updated.active ? 'Maintenance schedule activated.' : 'Maintenance schedule deactivated.')
    } catch (error) {
      const parsed = parseApiError(error)
      if (parsed.status === 409) {
        await invalidateScheduleData(activationSchedule.id)
        setActivationSchedule(null)
        notifyError('This schedule changed after you opened it. The latest state is being refreshed.')
      } else {
        notifyApiError(parsed, 'Unable to change maintenance schedule status.')
      }
    }
  }

  function resetFilters() {
    setVehicleFilter('')
    setStatusFilter('ALL')
    setActiveFilter('ALL')
  }

  if (vehiclesQuery.isLoading || schedulesQuery.isLoading) {
    return <PageLoadingState />
  }

  const loadError = vehiclesQuery.error || schedulesQuery.error
  if (loadError) {
    const parsed = parseApiError(loadError)
    return (
      <PageErrorState
        title="Unable to load maintenance"
        description={parsed.message || 'The maintenance data could not be loaded.'}
        onRetry={() => {
          void vehiclesQuery.refetch()
          void schedulesQuery.refetch()
        }}
      />
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold">Maintenance</h1>
          <p className="text-sm text-muted-foreground">
            Track service cycles, due thresholds, and the quality of reported odometer observations.
          </p>
        </div>
        {canManage ? (
          <Button type="button" className="min-h-11" disabled={vehicles.length === 0} onClick={() => setIsCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create schedule
          </Button>
        ) : null}
      </header>

      {user?.role === 'DRIVER' && vehicles.length === 0 ? (
        <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
          No vehicles are currently assigned to you, so there are no active maintenance schedules to display.
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Maintenance summary">
        <SummaryCard label="Overdue" value={summary.overdue} icon={TriangleAlert} tone="red" />
        <SummaryCard label="Due" value={summary.due} icon={Wrench} tone="orange" />
        <SummaryCard label="Due Soon" value={summary.dueSoon} icon={CalendarClock} tone="amber" />
        <SummaryCard
          label="Unknown mileage/status"
          value={summary.unknown}
          icon={CircleHelp}
          tone="slate"
          description="Unique schedules with unknown overall or mileage status"
        />
      </section>

      <Card>
        <CardHeader>
          <h2 className="flex items-center gap-2 text-lg font-semibold leading-none tracking-tight"><Filter className="h-4 w-4" /> Filters</h2>
          <CardDescription>Status filtering is applied to the backend-authorized schedule collection.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="maintenance-filter-vehicle">Vehicle</Label>
            <select
              id="maintenance-filter-vehicle"
              className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:h-10 sm:text-sm"
              value={vehicleFilter}
              onChange={(event) => setVehicleFilter(event.target.value)}
            >
              <option value="">All accessible vehicles</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.plateNumber} · {vehicle.make} {vehicle.model}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-filter-status">Overall status</Label>
            <select
              id="maintenance-filter-status"
              className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:h-10 sm:text-sm"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as MaintenanceStatus | 'ALL')}
            >
              {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-filter-active">Monitoring state</Label>
            <select
              id="maintenance-filter-active"
              className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:h-10 sm:text-sm"
              value={activeFilter}
              onChange={(event) => setActiveFilter(event.target.value as ActiveFilter)}
            >
              <option value="ALL">Active and inactive</option>
              <option value="ACTIVE">Active only</option>
              <option value="INACTIVE">Inactive only</option>
            </select>
          </div>
          <div className="flex items-end">
            <Button type="button" variant="outline" className="w-full" onClick={resetFilters}>Reset filters</Button>
          </div>
        </CardContent>
      </Card>

      {schedules.length === 0 ? (
        <PageEmptyState
          title={activeFilter === 'ACTIVE' ? 'No active schedules' : 'No maintenance schedules'}
          description={
            user?.role === 'DRIVER'
              ? 'Your currently assigned vehicles do not have schedules matching these filters.'
              : 'Create a schedule or change the filters to begin monitoring maintenance.'
          }
          action={canManage && vehicles.length > 0 ? (
            <Button type="button" onClick={() => setIsCreateOpen(true)}>Create schedule</Button>
          ) : undefined}
        />
      ) : visibleSchedules.length === 0 ? (
        <PageEmptyState
          title="No schedules match these filters"
          description="Change the overall status or reset the filters to see other schedules."
          action={<Button type="button" variant="outline" onClick={resetFilters}>Reset filters</Button>}
        />
      ) : (
        <section className="grid gap-4 xl:grid-cols-2" aria-label="Maintenance schedules">
          {visibleSchedules.map((schedule) => {
            const vehicle = vehicleById.get(schedule.vehicleId)
            return (
              <Card key={schedule.id} className="overflow-hidden">
                <CardHeader className="border-b border-border/70 bg-secondary/20">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardDescription>
                        {vehicle ? `${vehicle.plateNumber} · ${vehicle.make} ${vehicle.model}` : shortId(schedule.vehicleId)}
                      </CardDescription>
                      <h2 className="mt-1 text-lg font-semibold leading-none tracking-tight">{schedule.title}</h2>
                      <p className="mt-1 text-xs text-muted-foreground">Code: {schedule.maintenanceCode}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <MaintenanceStatusBadge status={schedule.status} />
                      <Badge variant={schedule.active ? 'secondary' : 'outline'}>
                        {schedule.active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-muted-foreground">Next due date</p>
                      <p className="font-semibold">{formatDate(schedule.nextDueDate)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Next due mileage</p>
                      <p className="font-semibold">{formatKilometers(schedule.nextDueOdometerKm)}</p>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <StatusDimension label="Date status" status={schedule.dateStatus} kind="date" />
                    <StatusDimension label="Mileage status" status={schedule.mileageStatus} kind="mileage" />
                  </div>
                  <OdometerSummary odometer={schedule.odometer} />
                  <div className="flex flex-wrap gap-2 border-t border-border/70 pt-4">
                    <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setDetailScheduleId(schedule.id)}>
                      <History className="h-4 w-4" /> Details & history
                    </Button>
                    {canManage ? (
                      <>
                        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void loadFreshSchedule(schedule.id, 'edit')}>
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          disabled={!schedule.active}
                          onClick={() => void loadFreshSchedule(schedule.id, 'complete')}
                        >
                          <CheckCircle2 className="h-4 w-4" /> Complete
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setActivationSchedule(schedule)}>
                          {schedule.active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                          {schedule.active ? 'Deactivate' : 'Activate'}
                        </Button>
                      </>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </section>
      )}

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create maintenance schedule</DialogTitle>
            <DialogDescription>Configure at least one date or mileage recurrence dimension.</DialogDescription>
          </DialogHeader>
          {isCreateOpen ? (
            <MaintenanceScheduleForm
              mode="create"
              vehicles={vehicles}
              isSubmitting={createMutation.isPending}
              onSubmit={submitCreate}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editSchedule)}
        onOpenChange={(open) => {
          if (!open) {
            setEditConflict(null)
            setEditSchedule(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit maintenance schedule</DialogTitle>
            <DialogDescription>Review recurrence thresholds before saving. Concurrent changes will not be overwritten.</DialogDescription>
          </DialogHeader>
          {editSchedule ? (
            <>
              {editConflict ? <ConflictServerSnapshot schedule={editConflict} /> : null}
              <MaintenanceScheduleForm
                key={editSchedule.id}
                mode="edit"
                schedule={editSchedule}
                submissionVersion={editConflict?.version}
                vehicles={vehicles}
                isSubmitting={updateMutation.isPending}
                onSubmit={submitUpdate}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(completionSchedule)} onOpenChange={(open) => { if (!open) setCompletionSchedule(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record maintenance completion</DialogTitle>
            <DialogDescription>Thresholds advance only after the backend confirms this service record.</DialogDescription>
          </DialogHeader>
          {completionSchedule ? (
            <MaintenanceCompletionForm
              key={`${completionSchedule.id}-${completionSchedule.version}`}
              schedule={completionSchedule}
              isSubmitting={completionMutation.isPending}
              onSubmit={submitCompletion}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(activationSchedule)} onOpenChange={(open) => { if (!open) setActivationSchedule(null) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{activationSchedule?.active ? 'Deactivate schedule?' : 'Activate schedule?'}</DialogTitle>
            <DialogDescription>
              {activationSchedule?.active
                ? 'Deactivation stops active monitoring while preserving service and alert history.'
                : 'Activation resumes maintenance monitoring for the current due thresholds.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setActivationSchedule(null)}>Cancel</Button>
            <Button type="button" disabled={activationMutation.isPending} onClick={() => void confirmActivationChange()}>
              {activationMutation.isPending ? 'Updating…' : activationSchedule?.active ? 'Deactivate' : 'Activate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detailScheduleId)} onOpenChange={(open) => { if (!open) setDetailScheduleId(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule details and service history</DialogTitle>
            <DialogDescription>History is read-only and retained across schedule lifecycle changes.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[75vh] space-y-5 overflow-y-auto px-6 pb-6">
            {detailQuery.isLoading || historyQuery.isLoading ? <PageLoadingState /> : null}
            {detailQuery.error || historyQuery.error ? (
              <PageErrorState
                title="Unable to load schedule history"
                description={parseApiError(detailQuery.error || historyQuery.error).message || 'Schedule history is unavailable.'}
                onRetry={() => {
                  void detailQuery.refetch()
                  void historyQuery.refetch()
                }}
              />
            ) : null}
            {detailQuery.data ? <ScheduleDetail schedule={detailQuery.data} /> : null}
            {historyQuery.data ? <ServiceHistory records={historyQuery.data} /> : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ConflictServerSnapshot({ schedule }: { schedule: MaintenanceScheduleResponse }) {
  return (
    <section className="mx-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
      <p className="font-semibold">The schedule changed on the server</p>
      <p className="mt-1">
        Your draft remains in the form. Review the latest server values below before choosing Save changes again.
      </p>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        <div><dt className="font-medium">Latest title</dt><dd>{schedule.title}</dd></div>
        <div><dt className="font-medium">Latest version</dt><dd>{schedule.version}</dd></div>
        <div><dt className="font-medium">Latest date interval</dt><dd>{schedule.intervalDays == null ? 'Not configured' : `${schedule.intervalDays} days`}</dd></div>
        <div><dt className="font-medium">Latest next due date</dt><dd>{formatDate(schedule.nextDueDate)}</dd></div>
        <div><dt className="font-medium">Latest mileage interval</dt><dd>{formatKilometers(schedule.intervalKm)}</dd></div>
        <div><dt className="font-medium">Latest next due mileage</dt><dd>{formatKilometers(schedule.nextDueOdometerKm)}</dd></div>
        <div><dt className="font-medium">Latest due-soon days</dt><dd>{schedule.dueSoonDays}</dd></div>
        <div><dt className="font-medium">Latest due-soon mileage</dt><dd>{formatKilometers(schedule.dueSoonKm)}</dd></div>
      </dl>
    </section>
  )
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  tone,
  description,
}: {
  label: string
  value: number
  icon: typeof Wrench
  tone: 'red' | 'orange' | 'amber' | 'slate'
  description?: string
}) {
  const toneClasses = {
    red: 'bg-red-50 text-red-700',
    orange: 'bg-orange-50 text-orange-700',
    amber: 'bg-amber-50 text-amber-700',
    slate: 'bg-slate-100 text-slate-700',
  }
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div>
          <CardDescription>{label}</CardDescription>
          <p className="mt-2 text-3xl font-semibold leading-none tracking-tight">{value}</p>
          {description ? <p className="mt-2 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        <span className={`rounded-xl p-2 ${toneClasses[tone]}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
      </CardHeader>
    </Card>
  )
}

function ScheduleDetail({ schedule }: { schedule: MaintenanceScheduleResponse }) {
  return (
    <section className="space-y-3 rounded-xl border border-border p-4" aria-label="Schedule details">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">{schedule.title}</h3>
          <p className="text-xs text-muted-foreground">{schedule.maintenanceCode}</p>
        </div>
        <MaintenanceStatusBadge status={schedule.status} />
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <p><span className="text-muted-foreground">Date recurrence:</span> {schedule.intervalDays ? `${schedule.intervalDays} days` : 'Not configured'}</p>
        <p><span className="text-muted-foreground">Mileage recurrence:</span> {formatKilometers(schedule.intervalKm)}</p>
        <p><span className="text-muted-foreground">Due-soon date window:</span> {schedule.dueSoonDays} days</p>
        <p><span className="text-muted-foreground">Due-soon mileage window:</span> {formatKilometers(schedule.dueSoonKm)}</p>
      </div>
      <OdometerSummary odometer={schedule.odometer} />
    </section>
  )
}

function ServiceHistory({ records }: { records: Awaited<ReturnType<typeof maintenanceHistoryRequest>> }) {
  if (records.length === 0) {
    return (
      <PageEmptyState title="No service history" description="No maintenance completion has been recorded for this schedule." />
    )
  }

  return (
    <section className="space-y-3" aria-label="Service history">
      <div className="flex items-center gap-2">
        <ClipboardList className="h-4 w-4" aria-hidden="true" />
        <h3 className="font-semibold">Service history</h3>
      </div>
      {records.map((record) => (
        <article key={record.id} className="rounded-xl border border-border p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-semibold">{formatDate(record.serviceDate)}</p>
            <p>{record.serviceCost == null ? 'Cost not recorded' : formatPhpCurrency(record.serviceCost)}</p>
          </div>
          <div className="mt-2 grid gap-1 text-muted-foreground sm:grid-cols-2">
            <p>{`Odometer: ${formatKilometers(record.odometerKm)}`}</p>
            <p>{`Provider: ${record.provider || 'Not recorded'}`}</p>
            <p>{`Completed by: ${shortId(record.completedBy)}`}</p>
            <p>{`Recorded: ${new Date(record.createdAt).toLocaleString()}`}</p>
          </div>
          {record.notes ? <p className="mt-3 whitespace-pre-wrap rounded-lg bg-muted/50 p-3">{record.notes}</p> : null}
        </article>
      ))}
    </section>
  )
}
