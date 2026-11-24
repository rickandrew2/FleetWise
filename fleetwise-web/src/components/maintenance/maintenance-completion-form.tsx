import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ApiErrorResponse, MaintenanceCompletionRequest, MaintenanceScheduleResponse } from '@/types/api'

function localIsoDate() {
  const today = new Date()
  const offset = today.getTimezoneOffset() * 60_000
  return new Date(today.getTime() - offset).toISOString().slice(0, 10)
}

const completionFormSchema = z.object({
  serviceDate: z.string().min(1, 'Service date is required'),
  odometerKm: z.string().refine(
    (value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) >= 0),
    'Odometer must be zero or greater',
  ),
  serviceCost: z.string().refine(
    (value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) >= 0),
    'Service cost must be zero or greater',
  ),
  provider: z.string().max(150, 'Provider must be 150 characters or fewer'),
  notes: z.string().max(2000, 'Notes must be 2,000 characters or fewer'),
})

type CompletionFormValues = z.infer<typeof completionFormSchema>

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="text-xs text-destructive">{message}</p> : null
}

export function MaintenanceCompletionForm({
  schedule,
  isSubmitting,
  onSubmit,
}: {
  schedule: MaintenanceScheduleResponse
  isSubmitting: boolean
  onSubmit: (payload: MaintenanceCompletionRequest) => Promise<ApiErrorResponse | null>
}) {
  const today = localIsoDate()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CompletionFormValues>({
    resolver: zodResolver(completionFormSchema),
    defaultValues: {
      serviceDate: today,
      odometerKm: '',
      serviceCost: '',
      provider: '',
      notes: '',
    },
  })

  function applyFieldErrors(fieldErrors?: Record<string, string>) {
    if (!fieldErrors) {
      return
    }
    for (const [field, message] of Object.entries(fieldErrors)) {
      if (field === 'serviceDate' || field === 'odometerKm' || field === 'serviceCost' || field === 'provider' || field === 'notes') {
        setError(field, { message })
      }
    }
  }

  const submit = handleSubmit(async (values) => {
    if (values.serviceDate > today) {
      setError('serviceDate', { message: 'Service date cannot be in the future' })
      return
    }
    if (schedule.intervalKm != null && values.odometerKm === '') {
      setError('odometerKm', { message: 'Odometer is required for mileage-based maintenance' })
      return
    }

    const error = await onSubmit({
      version: schedule.version,
      serviceDate: values.serviceDate,
      odometerKm: values.odometerKm === '' ? null : Number(values.odometerKm),
      serviceCost: values.serviceCost === '' ? null : Number(values.serviceCost),
      provider: values.provider.trim() || null,
      notes: values.notes.trim() || null,
    })
    applyFieldErrors(error?.fieldErrors)
  })

  return (
    <form onSubmit={submit} className="max-h-[75vh] space-y-5 overflow-y-auto px-6 pb-6" noValidate>
      {!schedule.active ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
          Reactivate this schedule before recording a completion.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="completion-service-date">Service date</Label>
          <Input
            id="completion-service-date"
            type="date"
            max={today}
            aria-invalid={Boolean(errors.serviceDate)}
            aria-describedby={errors.serviceDate ? 'completion-service-date-error' : undefined}
            {...register('serviceDate')}
          />
          <FieldError id="completion-service-date-error" message={errors.serviceDate?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="completion-odometer">Odometer (km){schedule.intervalKm != null ? ' *' : ''}</Label>
          <Input
            id="completion-odometer"
            type="number"
            min="0"
            step="0.01"
            aria-invalid={Boolean(errors.odometerKm)}
            aria-describedby={errors.odometerKm ? 'completion-odometer-error' : undefined}
            {...register('odometerKm')}
          />
          <FieldError id="completion-odometer-error" message={errors.odometerKm?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="completion-cost">Service cost</Label>
          <Input
            id="completion-cost"
            type="number"
            min="0"
            step="0.01"
            aria-invalid={Boolean(errors.serviceCost)}
            aria-describedby={errors.serviceCost ? 'completion-cost-error' : undefined}
            {...register('serviceCost')}
          />
          <FieldError id="completion-cost-error" message={errors.serviceCost?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="completion-provider">Provider</Label>
          <Input
            id="completion-provider"
            maxLength={150}
            aria-invalid={Boolean(errors.provider)}
            aria-describedby={errors.provider ? 'completion-provider-error' : undefined}
            {...register('provider')}
          />
          <FieldError id="completion-provider-error" message={errors.provider?.message} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="completion-notes">Notes</Label>
        <textarea
          id="completion-notes"
          rows={4}
          maxLength={2000}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-invalid={Boolean(errors.notes)}
          aria-describedby={errors.notes ? 'completion-notes-error' : undefined}
          {...register('notes')}
        />
        <FieldError id="completion-notes-error" message={errors.notes?.message} />
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting || !schedule.active} className="min-h-11">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {isSubmitting ? 'Recording…' : 'Record completion'}
        </Button>
      </div>
    </form>
  )
}
