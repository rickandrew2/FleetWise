import { zodResolver } from '@hookform/resolvers/zod'
import { Save } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type {
  ApiErrorResponse,
  MaintenanceScheduleCreateRequest,
  MaintenanceScheduleResponse,
  MaintenanceScheduleUpdateRequest,
  VehicleResponse,
} from '@/types/api'

const optionalPositiveNumber = (label: string) => z.string().refine(
  (value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) > 0),
  `${label} must be greater than zero`,
)

const optionalPositiveInteger = (label: string) => z.string().refine(
  (value) => value === '' || (Number.isInteger(Number(value)) && Number(value) > 0),
  `${label} must be a whole number greater than zero`,
)

const optionalNonNegativeNumber = (label: string) => z.string().refine(
  (value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) >= 0),
  `${label} must be zero or greater`,
)

const requiredNonNegativeNumber = (label: string) => z.string().refine(
  (value) => value !== '' && !Number.isNaN(Number(value)) && Number(value) >= 0,
  `${label} is required and must be zero or greater`,
)

const requiredNonNegativeInteger = (label: string) => z.string().refine(
  (value) => value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0,
  `${label} is required and must be a whole number zero or greater`,
)

const scheduleFormSchema = z.object({
  vehicleId: z.string(),
  maintenanceCode: z.string().trim().max(40, 'Maintenance code must be 40 characters or fewer'),
  title: z.string().trim().min(1, 'Title is required').max(120, 'Title must be 120 characters or fewer'),
  intervalDays: optionalPositiveInteger('Date interval'),
  intervalKm: optionalPositiveNumber('Mileage interval'),
  nextDueDate: z.string(),
  nextDueOdometerKm: optionalNonNegativeNumber('Next due odometer'),
  dueSoonDays: requiredNonNegativeInteger('Due-soon days'),
  dueSoonKm: requiredNonNegativeNumber('Due-soon kilometers'),
  active: z.boolean(),
}).superRefine((values, context) => {
  if (!values.intervalDays && !values.intervalKm) {
    context.addIssue({ code: 'custom', path: ['intervalDays'], message: 'Configure a date or mileage recurrence' })
  }
  if (Boolean(values.intervalDays) !== Boolean(values.nextDueDate)) {
    context.addIssue({ code: 'custom', path: ['nextDueDate'], message: 'Date interval and next due date are required together' })
  }
  if (Boolean(values.intervalKm) !== Boolean(values.nextDueOdometerKm)) {
    context.addIssue({
      code: 'custom',
      path: ['nextDueOdometerKm'],
      message: 'Mileage interval and next due odometer are required together',
    })
  }
  if (!values.vehicleId) {
    context.addIssue({ code: 'custom', path: ['vehicleId'], message: 'Vehicle is required' })
  }
  if (!values.maintenanceCode) {
    context.addIssue({ code: 'custom', path: ['maintenanceCode'], message: 'Maintenance code is required' })
  } else if (!/^[A-Za-z0-9_-]+$/.test(values.maintenanceCode)) {
    context.addIssue({
      code: 'custom',
      path: ['maintenanceCode'],
      message: 'Use letters, numbers, underscores, or hyphens only',
    })
  }
})

export type MaintenanceScheduleFormValues = z.infer<typeof scheduleFormSchema>

type CreateProps = {
  mode: 'create'
  vehicles: VehicleResponse[]
  isSubmitting: boolean
  onSubmit: (payload: MaintenanceScheduleCreateRequest) => Promise<ApiErrorResponse | null>
}

type EditProps = {
  mode: 'edit'
  schedule: MaintenanceScheduleResponse
  submissionVersion?: number
  vehicles: VehicleResponse[]
  isSubmitting: boolean
  onSubmit: (payload: MaintenanceScheduleUpdateRequest) => Promise<ApiErrorResponse | null>
}

type MaintenanceScheduleFormProps = CreateProps | EditProps

function numberOrNull(value: string) {
  return value === '' ? null : Number(value)
}

function defaultValues(props: MaintenanceScheduleFormProps): MaintenanceScheduleFormValues {
  if (props.mode === 'edit') {
    const schedule = props.schedule
    return {
      vehicleId: schedule.vehicleId,
      maintenanceCode: schedule.maintenanceCode,
      title: schedule.title,
      intervalDays: schedule.intervalDays?.toString() ?? '',
      intervalKm: schedule.intervalKm?.toString() ?? '',
      nextDueDate: schedule.nextDueDate ?? '',
      nextDueOdometerKm: schedule.nextDueOdometerKm?.toString() ?? '',
      dueSoonDays: schedule.dueSoonDays.toString(),
      dueSoonKm: schedule.dueSoonKm.toString(),
      active: schedule.active,
    }
  }

  return {
    vehicleId: '',
    maintenanceCode: '',
    title: '',
    intervalDays: '',
    intervalKm: '',
    nextDueDate: '',
    nextDueOdometerKm: '',
    dueSoonDays: '30',
    dueSoonKm: '1000',
    active: true,
  }
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="text-xs text-destructive">{message}</p> : null
}

export function MaintenanceScheduleForm(props: MaintenanceScheduleFormProps) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MaintenanceScheduleFormValues>({
    resolver: zodResolver(scheduleFormSchema),
    defaultValues: defaultValues(props),
  })

  function applyFieldErrors(fieldErrors?: Record<string, string>) {
    if (!fieldErrors) {
      return
    }
    for (const [field, message] of Object.entries(fieldErrors)) {
      if (field in defaultValues(props)) {
        setError(field as keyof MaintenanceScheduleFormValues, { message })
      }
    }
  }

  const submit = handleSubmit(async (values) => {
    if (props.mode === 'create') {
      const error = await props.onSubmit({
        vehicleId: values.vehicleId,
        maintenanceCode: values.maintenanceCode.trim(),
        title: values.title.trim(),
        intervalDays: numberOrNull(values.intervalDays),
        intervalKm: numberOrNull(values.intervalKm),
        nextDueDate: values.nextDueDate || null,
        nextDueOdometerKm: numberOrNull(values.nextDueOdometerKm),
        dueSoonDays: numberOrNull(values.dueSoonDays),
        dueSoonKm: numberOrNull(values.dueSoonKm),
        active: values.active,
      })
      applyFieldErrors(error?.fieldErrors)
      return
    }

    const error = await props.onSubmit({
      version: props.submissionVersion ?? props.schedule.version,
      title: values.title.trim(),
      intervalDays: numberOrNull(values.intervalDays),
      intervalKm: numberOrNull(values.intervalKm),
      nextDueDate: values.nextDueDate || null,
      nextDueOdometerKm: numberOrNull(values.nextDueOdometerKm),
      dueSoonDays: Number(values.dueSoonDays),
      dueSoonKm: Number(values.dueSoonKm),
    })
    applyFieldErrors(error?.fieldErrors)
  })

  return (
    <form onSubmit={submit} className="max-h-[75vh] space-y-5 overflow-y-auto px-6 pb-6" noValidate>
      {props.mode === 'create' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="maintenance-vehicle">Vehicle</Label>
            <select
              id="maintenance-vehicle"
              className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:h-10 sm:text-sm"
              aria-invalid={Boolean(errors.vehicleId)}
              aria-describedby={errors.vehicleId ? 'maintenance-vehicle-error' : undefined}
              {...register('vehicleId')}
            >
              <option value="">Select a vehicle</option>
              {props.vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.plateNumber} · {vehicle.make} {vehicle.model}
                </option>
              ))}
            </select>
            <FieldError id="maintenance-vehicle-error" message={errors.vehicleId?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-code">Maintenance code</Label>
            <Input
              id="maintenance-code"
              placeholder="OIL_CHANGE"
              aria-invalid={Boolean(errors.maintenanceCode)}
              aria-describedby={errors.maintenanceCode ? 'maintenance-code-error' : undefined}
              {...register('maintenanceCode')}
            />
            <FieldError id="maintenance-code-error" message={errors.maintenanceCode?.message} />
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
          Vehicle and maintenance code cannot be changed after creation.
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="maintenance-title">Title</Label>
        <Input
          id="maintenance-title"
          placeholder="Engine oil and filter"
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? 'maintenance-title-error' : undefined}
          {...register('title')}
        />
        <FieldError id="maintenance-title-error" message={errors.title?.message} />
      </div>

      <fieldset className="space-y-3 rounded-xl border border-border/80 p-4">
        <legend className="px-1 text-sm font-semibold">Date recurrence</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="maintenance-interval-days">Repeat every (days)</Label>
            <Input
              id="maintenance-interval-days"
              type="number"
              min="1"
              step="1"
              aria-invalid={Boolean(errors.intervalDays)}
              aria-describedby={errors.intervalDays ? 'maintenance-interval-days-error' : undefined}
              {...register('intervalDays')}
            />
            <FieldError id="maintenance-interval-days-error" message={errors.intervalDays?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-next-date">Next due date</Label>
            <Input
              id="maintenance-next-date"
              type="date"
              aria-invalid={Boolean(errors.nextDueDate)}
              aria-describedby={errors.nextDueDate ? 'maintenance-next-date-error' : undefined}
              {...register('nextDueDate')}
            />
            <FieldError id="maintenance-next-date-error" message={errors.nextDueDate?.message} />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-xl border border-border/80 p-4">
        <legend className="px-1 text-sm font-semibold">Mileage recurrence</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="maintenance-interval-km">Repeat every (km)</Label>
            <Input
              id="maintenance-interval-km"
              type="number"
              min="0.01"
              step="0.01"
              aria-invalid={Boolean(errors.intervalKm)}
              aria-describedby={errors.intervalKm ? 'maintenance-interval-km-error' : undefined}
              {...register('intervalKm')}
            />
            <FieldError id="maintenance-interval-km-error" message={errors.intervalKm?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-next-odometer">Next due odometer (km)</Label>
            <Input
              id="maintenance-next-odometer"
              type="number"
              min="0"
              step="0.01"
              aria-invalid={Boolean(errors.nextDueOdometerKm)}
              aria-describedby={errors.nextDueOdometerKm ? 'maintenance-next-odometer-error' : undefined}
              {...register('nextDueOdometerKm')}
            />
            <FieldError id="maintenance-next-odometer-error" message={errors.nextDueOdometerKm?.message} />
          </div>
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="maintenance-due-soon-days">Due-soon window (days)</Label>
          <Input
            id="maintenance-due-soon-days"
            type="number"
            min="0"
            step="1"
            aria-invalid={Boolean(errors.dueSoonDays)}
            aria-describedby={errors.dueSoonDays ? 'maintenance-due-soon-days-error' : undefined}
            {...register('dueSoonDays')}
          />
          <FieldError id="maintenance-due-soon-days-error" message={errors.dueSoonDays?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="maintenance-due-soon-km">Due-soon window (km)</Label>
          <Input
            id="maintenance-due-soon-km"
            type="number"
            min="0"
            step="0.01"
            aria-invalid={Boolean(errors.dueSoonKm)}
            aria-describedby={errors.dueSoonKm ? 'maintenance-due-soon-km-error' : undefined}
            {...register('dueSoonKm')}
          />
          <FieldError id="maintenance-due-soon-km-error" message={errors.dueSoonKm?.message} />
        </div>
      </div>

      {props.mode === 'create' ? (
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="h-4 w-4 rounded border-input" {...register('active')} />
          Begin monitoring this schedule immediately
        </label>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={props.isSubmitting} className="min-h-11">
          <Save className="h-4 w-4" aria-hidden="true" />
          {props.isSubmitting ? 'Saving…' : props.mode === 'create' ? 'Create schedule' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
