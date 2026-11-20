import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpDown, Filter, Plus, Save, Search, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  accessibleVehiclesRequest,
  createRouteLogRequest,
  deleteRouteLogRequest,
  driverEfficiencyProfileRequest,
  parseApiError,
  routeEstimateRequest,
  routeLogStatsRequest,
  routesListRequest,
  searchLocationSuggestionsRequest,
  usersListRequest,
} from '@/lib/api'
import { formatPhpCurrency } from '@/lib/currency'
import { notifyApiError, notifyError, notifySuccess } from '@/lib/notify'
import { useAuth } from '@/providers/auth-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageEmptyState, PageErrorState, PageLoadingState } from '@/components/ui/page-state'
import type {
  DriverEfficiencyProfileResponse,
  LocationSuggestionResponse,
  LogQueryFilters,
  RouteEstimateResponse,
  RouteLogResponse,
  RouteLogUpsertRequest,
  UserSummaryResponse,
} from '@/types/api'

const dateRegex = /^\d{4}-\d{2}-\d{2}$/

const routeLogFormSchema = z.object({
  vehicleId: z.string().uuid('Vehicle is required'),
  driverId: z.string().optional(),
  tripDate: z.string().regex(dateRegex, 'Trip date is required'),
  originLabel: z.string().max(150, 'Origin label is too long').optional(),
  originLat: z
    .string()
    .refine((value) => !Number.isNaN(Number(value)) && Number(value) >= -90 && Number(value) <= 90, {
      message: 'Origin latitude must be between -90 and 90',
    }),
  originLng: z
    .string()
    .refine((value) => !Number.isNaN(Number(value)) && Number(value) >= -180 && Number(value) <= 180, {
      message: 'Origin longitude must be between -180 and 180',
    }),
  destinationLabel: z.string().max(150, 'Destination label is too long').optional(),
  destinationLat: z
    .string()
    .refine((value) => !Number.isNaN(Number(value)) && Number(value) >= -90 && Number(value) <= 90, {
      message: 'Destination latitude must be between -90 and 90',
    }),
  destinationLng: z
    .string()
    .refine((value) => !Number.isNaN(Number(value)) && Number(value) >= -180 && Number(value) <= 180, {
      message: 'Destination longitude must be between -180 and 180',
    }),
  actualFuelUsedLiters: z
    .string()
    .optional()
    .refine((value) => !value || (!Number.isNaN(Number(value)) && Number(value) >= 0), {
      message: 'Fuel used must be a non-negative number',
    }),
})

type RouteLogFormValues = z.infer<typeof routeLogFormSchema>

const initialRouteFormValues: RouteLogFormValues = {
  vehicleId: '',
  driverId: '',
  tripDate: new Date().toISOString().slice(0, 10),
  originLabel: '',
  originLat: '',
  originLng: '',
  destinationLabel: '',
  destinationLat: '',
  destinationLng: '',
  actualFuelUsedLiters: '',
}

const initialFilters: LogQueryFilters = {
  vehicleId: '',
  driverId: '',
  startDate: '',
  endDate: '',
}

type RouteSortField = 'tripDate' | 'distanceKm' | 'efficiencyScore'
type SortDirection = 'asc' | 'desc'
const EMPTY_ROUTES: RouteLogResponse[] = []

function toRoutePayload(values: RouteLogFormValues): RouteLogUpsertRequest {
  return {
    vehicleId: values.vehicleId,
    tripDate: values.tripDate,
    originLabel: values.originLabel?.trim() || null,
    originLat: Number(values.originLat),
    originLng: Number(values.originLng),
    destinationLabel: values.destinationLabel?.trim() || null,
    destinationLat: Number(values.destinationLat),
    destinationLng: Number(values.destinationLng),
    actualFuelUsedLiters: values.actualFuelUsedLiters ? Number(values.actualFuelUsedLiters) : null,
  }
}

function toOneDecimal(value: number | null) {
  if (value == null) {
    return 'N/A'
  }
  return value.toFixed(1)
}

function shortId(value: string | null) {
  if (!value) {
    return 'N/A'
  }
  return `${value.slice(0, 8)}...`
}

function weatherIcon(condition: string | null) {
  switch (condition) {
    case 'Clear Sky':
      return '☀️'
    case 'Partly Cloudy':
      return '⛅'
    case 'Foggy':
      return '🌫️'
    case 'Rainy':
      return '🌧️'
    case 'Rain Showers':
      return '🌦️'
    case 'Thunderstorm':
      return '⛈️'
    default:
      return '🌤️'
  }
}

function trendLabel(trend: DriverEfficiencyProfileResponse['trend']) {
  if (trend === 'IMPROVING') {
    return 'Improving'
  }
  if (trend === 'DECLINING') {
    return 'Declining'
  }
  return 'Stable'
}

function trendBadgeClass(trend: DriverEfficiencyProfileResponse['trend']) {
  if (trend === 'IMPROVING') {
    return 'bg-emerald-100 text-emerald-900'
  }
  if (trend === 'DECLINING') {
    return 'bg-red-100 text-red-900'
  }
  return 'bg-slate-100 text-slate-900'
}

function parseCoordinate(value: string | undefined) {
  if (!value) {
    return null
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function buildOsmEmbedUrl(latitude: number, longitude: number) {
  const delta = 0.01
  const minLongitude = Math.max(-180, longitude - delta)
  const minLatitude = Math.max(-90, latitude - delta)
  const maxLongitude = Math.min(180, longitude + delta)
  const maxLatitude = Math.min(90, latitude + delta)

  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLongitude}%2C${minLatitude}%2C${maxLongitude}%2C${maxLatitude}&layer=mapnik&marker=${latitude}%2C${longitude}`
}

function buildOsmViewUrl(latitude: number, longitude: number) {
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=14/${latitude}/${longitude}`
}

export function RoutesPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [estimateResult, setEstimateResult] = useState<RouteEstimateResponse | null>(null)
  const [estimateErrorMessage, setEstimateErrorMessage] = useState<string | null>(null)
  const [originSuggestions, setOriginSuggestions] = useState<LocationSuggestionResponse[]>([])
  const [destinationSuggestions, setDestinationSuggestions] = useState<LocationSuggestionResponse[]>([])
  const [isSearchingOrigin, setIsSearchingOrigin] = useState(false)
  const [isSearchingDestination, setIsSearchingDestination] = useState(false)
  const [draftFilters, setDraftFilters] = useState<LogQueryFilters>(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState<LogQueryFilters>(initialFilters)
  const [sortField, setSortField] = useState<RouteSortField>('tripDate')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const [pageSize, setPageSize] = useState(10)
  const [currentPage, setCurrentPage] = useState(1)

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles', 'accessible', user?.role],
    queryFn: () => accessibleVehiclesRequest(user!.role),
    enabled: Boolean(user?.role),
  })

  const canBrowseUsers = user?.role === 'ADMIN' || user?.role === 'FLEET_MANAGER'

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: usersListRequest,
    enabled: canBrowseUsers,
  })

  const usersLookupError = canBrowseUsers ? usersQuery.error : null

  const routesQuery = useQuery({
    queryKey: ['routes', appliedFilters],
    queryFn: () => routesListRequest(appliedFilters),
  })

  const routeStatsQuery = useQuery({
    queryKey: ['routeStats', appliedFilters],
    queryFn: () => routeLogStatsRequest(appliedFilters),
  })

  const driverIdsForProfiles = useMemo(
    () => Array.from(new Set((routesQuery.data ?? []).map((route) => route.driverId).filter((driverId): driverId is string => Boolean(driverId)))),
    [routesQuery.data],
  )

  const driverProfilesQuery = useQuery({
    queryKey: ['driver-efficiency-profiles', [...driverIdsForProfiles].sort().join(',')],
    enabled: driverIdsForProfiles.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(
        driverIdsForProfiles.map(async (driverId) => [driverId, await driverEfficiencyProfileRequest(driverId)] as const),
      )
      return Object.fromEntries(entries) as Record<string, DriverEfficiencyProfileResponse>
    },
  })

  const {
    register,
    handleSubmit,
    reset,
    getValues,
    setValue,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RouteLogFormValues>({
    resolver: zodResolver(routeLogFormSchema),
    defaultValues: initialRouteFormValues,
  })

  const createMutation = useMutation({
    mutationFn: createRouteLogRequest,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['routes'] }),
        queryClient.invalidateQueries({ queryKey: ['routeStats'] }),
      ])
      notifySuccess('Route log created successfully.')
      closeCreateForm()
    },
    onError: (error) => {
      const parsed = parseApiError(error)
      mapFieldErrors(parsed.fieldErrors)
      notifyApiError(parsed, 'Failed to create route log.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteRouteLogRequest,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['routes'] }),
        queryClient.invalidateQueries({ queryKey: ['routeStats'] }),
      ])
      notifySuccess('Route log deleted successfully.')
    },
    onError: (error) => {
      const parsed = parseApiError(error)
      notifyApiError(parsed, 'Failed to delete route log.')
    },
  })

  const estimateMutation = useMutation({
    mutationFn: routeEstimateRequest,
    onSuccess: (result) => {
      setEstimateResult(result)
      setEstimateErrorMessage(null)
    },
    onError: (error) => {
      const parsed = parseApiError(error)
      setEstimateResult(null)
      setEstimateErrorMessage(parsed.message || 'Unable to estimate route fuel cost.')
      notifyApiError(parsed, 'Failed to calculate route estimate.')
    },
  })

  const watchedVehicleId = watch('vehicleId')
  const watchedOriginLat = watch('originLat')
  const watchedOriginLng = watch('originLng')
  const watchedDestinationLat = watch('destinationLat')
  const watchedDestinationLng = watch('destinationLng')

  const originLatitude = useMemo(() => parseCoordinate(watchedOriginLat), [watchedOriginLat])
  const originLongitude = useMemo(() => parseCoordinate(watchedOriginLng), [watchedOriginLng])
  const destinationLatitude = useMemo(() => parseCoordinate(watchedDestinationLat), [watchedDestinationLat])
  const destinationLongitude = useMemo(() => parseCoordinate(watchedDestinationLng), [watchedDestinationLng])

  const originMapEmbedUrl =
    originLatitude != null && originLongitude != null ? buildOsmEmbedUrl(originLatitude, originLongitude) : null
  const originMapViewUrl =
    originLatitude != null && originLongitude != null ? buildOsmViewUrl(originLatitude, originLongitude) : null
  const destinationMapEmbedUrl =
    destinationLatitude != null && destinationLongitude != null
      ? buildOsmEmbedUrl(destinationLatitude, destinationLongitude)
      : null
  const destinationMapViewUrl =
    destinationLatitude != null && destinationLongitude != null
      ? buildOsmViewUrl(destinationLatitude, destinationLongitude)
      : null

  const vehicleLabelById = useMemo(() => {
    const data = vehiclesQuery.data ?? []
    return new Map(data.map((vehicle) => [vehicle.id, `${vehicle.plateNumber} • ${vehicle.make} ${vehicle.model}`]))
  }, [vehiclesQuery.data])

  const vehicles = vehiclesQuery.data ?? []
  const availableDrivers = useMemo<UserSummaryResponse[]>(() => {
    if (canBrowseUsers && usersQuery.data && usersQuery.data.length > 0) {
      return usersQuery.data.filter((candidate) => candidate.role === 'DRIVER')
    }

    return canBrowseUsers ? [] : user ? [{ id: user.userId, name: user.email, email: user.email, role: user.role }] : []
  }, [canBrowseUsers, user, usersQuery.data])
  const driverLabelById = useMemo(() => {
    const map = new Map<string, string>()
    availableDrivers.forEach((driver) => {
      map.set(driver.id, `${driver.name || 'Unknown'} • ${driver.email}`)
    })
    return map
  }, [availableDrivers])
  const driverProfilesById = driverProfilesQuery.data ?? {}
  const routes = routesQuery.data ?? EMPTY_ROUTES
  const stats = routeStatsQuery.data
  const canDelete = user?.role === 'ADMIN'
  const canCreate = vehicles.length > 0 && (!canBrowseUsers || availableDrivers.length > 0)

  const usersLookupErrorMessage = usersLookupError
    ? parseApiError(usersLookupError).message || 'Unable to load driver list for filtering.'
    : null

  const sortedRoutes = useMemo(() => {
    const data = [...routes]

    data.sort((a, b) => {
      const leftValue =
        sortField === 'tripDate'
          ? a.tripDate
          : sortField === 'distanceKm'
            ? (a.distanceKm ?? Number.NEGATIVE_INFINITY)
            : (a.efficiencyScore ?? Number.NEGATIVE_INFINITY)

      const rightValue =
        sortField === 'tripDate'
          ? b.tripDate
          : sortField === 'distanceKm'
            ? (b.distanceKm ?? Number.NEGATIVE_INFINITY)
            : (b.efficiencyScore ?? Number.NEGATIVE_INFINITY)

      if (leftValue < rightValue) {
        return sortDirection === 'asc' ? -1 : 1
      }

      if (leftValue > rightValue) {
        return sortDirection === 'asc' ? 1 : -1
      }

      return 0
    })

    return data
  }, [routes, sortDirection, sortField])

  const totalRows = sortedRoutes.length
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))
  const normalizedCurrentPage = Math.min(currentPage, totalPages)

  const pageStartIndex = (normalizedCurrentPage - 1) * pageSize
  const paginatedRoutes = sortedRoutes.slice(pageStartIndex, pageStartIndex + pageSize)
  const rangeStart = totalRows === 0 ? 0 : pageStartIndex + 1
  const rangeEnd = Math.min(totalRows, pageStartIndex + paginatedRoutes.length)

  const isLoading = vehiclesQuery.isLoading || routesQuery.isLoading || routeStatsQuery.isLoading || (canBrowseUsers && usersQuery.isLoading)

  if (isLoading) {
    return <PageLoadingState />
  }

  const firstError = vehiclesQuery.error || routesQuery.error || routeStatsQuery.error
  if (firstError) {
    const parsed = parseApiError(firstError)
    return (
      <PageErrorState
        title="Unable to load routes"
        description={parsed.message || 'Unexpected API error.'}
        onRetry={() => {
          void vehiclesQuery.refetch()
          void routesQuery.refetch()
          void routeStatsQuery.refetch()
        }}
      />
    )
  }

  function mapFieldErrors(fieldErrors?: Record<string, string>) {
    if (!fieldErrors) {
      return
    }

    Object.entries(fieldErrors).forEach(([field, message]) => {
      if (field in initialRouteFormValues) {
        setError(field as keyof RouteLogFormValues, { message })
      }
    })
  }

  function closeCreateForm() {
    setIsCreateOpen(false)
    setEstimateResult(null)
    setEstimateErrorMessage(null)
    setOriginSuggestions([])
    setDestinationSuggestions([])
    reset(initialRouteFormValues)
  }

  async function searchSuggestions(kind: 'origin' | 'destination') {
    const field = kind === 'origin' ? 'originLabel' : 'destinationLabel'
    const query = getValues(field)?.trim() || ''

    if (query.length < 3) {
      notifyError('Type at least 3 characters to search for a location.')
      return
    }

    if (kind === 'origin') {
      setIsSearchingOrigin(true)
    } else {
      setIsSearchingDestination(true)
    }

    try {
      const suggestions = await searchLocationSuggestionsRequest(query)
      if (kind === 'origin') {
        setOriginSuggestions(suggestions)
      } else {
        setDestinationSuggestions(suggestions)
      }

      if (suggestions.length === 0) {
        notifyError('No matching locations found. Try a more specific address.')
      }
    } catch (error) {
      const parsed = parseApiError(error)
      notifyApiError(parsed, 'Failed to search locations.')
    } finally {
      if (kind === 'origin') {
        setIsSearchingOrigin(false)
      } else {
        setIsSearchingDestination(false)
      }
    }
  }

  function applySuggestion(kind: 'origin' | 'destination', suggestion: LocationSuggestionResponse) {
    if (kind === 'origin') {
      setValue('originLabel', suggestion.label, { shouldValidate: true, shouldDirty: true })
      setValue('originLat', suggestion.latitude.toFixed(6), { shouldValidate: true, shouldDirty: true })
      setValue('originLng', suggestion.longitude.toFixed(6), { shouldValidate: true, shouldDirty: true })
      setOriginSuggestions([])
      return
    }

    setValue('destinationLabel', suggestion.label, { shouldValidate: true, shouldDirty: true })
    setValue('destinationLat', suggestion.latitude.toFixed(6), { shouldValidate: true, shouldDirty: true })
    setValue('destinationLng', suggestion.longitude.toFixed(6), { shouldValidate: true, shouldDirty: true })
    setDestinationSuggestions([])
  }

  function handleCreateOpenChange(open: boolean) {
    if (open) {
      setIsCreateOpen(true)
      return
    }
    closeCreateForm()
  }

  async function calculateEstimate() {
    const values = getValues()
    if (!values.vehicleId || !values.originLat || !values.originLng || !values.destinationLat || !values.destinationLng) {
      notifyError('Select a vehicle and provide complete origin/destination coordinates before estimating.')
      return
    }

    const originLat = Number(values.originLat)
    const originLng = Number(values.originLng)
    const destinationLat = Number(values.destinationLat)
    const destinationLng = Number(values.destinationLng)

    if (
      Number.isNaN(originLat) ||
      Number.isNaN(originLng) ||
      Number.isNaN(destinationLat) ||
      Number.isNaN(destinationLng)
    ) {
      notifyError('Coordinates must be valid numbers.')
      return
    }

    setEstimateErrorMessage(null)
    await estimateMutation.mutateAsync({
      vehicleId: values.vehicleId,
      originLat,
      originLng,
      destinationLat,
      destinationLng,
    })
  }

  function applyFilters() {
    if (draftFilters.startDate && !dateRegex.test(draftFilters.startDate)) {
      notifyError('Start date must be in YYYY-MM-DD format.')
      return
    }

    if (draftFilters.endDate && !dateRegex.test(draftFilters.endDate)) {
      notifyError('End date must be in YYYY-MM-DD format.')
      return
    }

    if (draftFilters.startDate && draftFilters.endDate && draftFilters.startDate > draftFilters.endDate) {
      notifyError('Start date must be before end date.')
      return
    }

    setAppliedFilters({ ...draftFilters })
    setCurrentPage(1)
  }

  function resetFilters() {
    setDraftFilters(initialFilters)
    setAppliedFilters(initialFilters)
    setCurrentPage(1)
  }

  function toggleSort(field: RouteSortField) {
    if (sortField === field) {
      setSortDirection((previous) => (previous === 'asc' ? 'desc' : 'asc'))
      return
    }

    setSortField(field)
    setSortDirection('desc')
    setCurrentPage(1)
  }

  function getSortLabel(field: RouteSortField) {
    if (sortField !== field) {
      return 'Not sorted'
    }

    return sortDirection === 'asc' ? 'Sorted ascending' : 'Sorted descending'
  }

  const onSubmit = handleSubmit(async (values) => {
    if (canBrowseUsers && !values.driverId) {
      setError('driverId', { message: 'Driver is required' })
      return
    }

    const payload: RouteLogUpsertRequest = canBrowseUsers
      ? { ...toRoutePayload(values), driverId: values.driverId }
      : toRoutePayload(values)
    await createMutation.mutateAsync(payload)
  })

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Routes</h1>
          <p className="text-sm text-muted-foreground">Capture trip coordinates, track route performance, and audit fuel efficiency.</p>
        </div>

        <Button type="button" onClick={() => setIsCreateOpen(true)} disabled={!canCreate} className="min-h-11 min-w-11">
          <Plus className="mr-2 h-4 w-4" />
          Add Route
        </Button>
      </header>

      {vehicles.length === 0 ? (
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          {user?.role === 'DRIVER'
            ? 'No vehicles are currently assigned to you. Historical routes remain available, but new entries are disabled.'
            : 'No vehicles are available. New routes are disabled until a vehicle exists.'}
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Total Trips</CardDescription>
            <CardTitle>{stats?.totalTrips ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Total Distance</CardDescription>
            <CardTitle>{toOneDecimal(stats?.totalDistanceKm ?? null)} km</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Average Efficiency Score</CardDescription>
            <CardTitle>{toOneDecimal(stats?.averageEfficiencyScore ?? null)}</CardTitle>
          </CardHeader>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Filter by vehicle, driver, and trip dates.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="route-filter-vehicle-id">Vehicle</Label>
            <select
              id="route-filter-vehicle-id"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={draftFilters.vehicleId || ''}
              onChange={(event) => setDraftFilters((prev) => ({ ...prev, vehicleId: event.target.value }))}
            >
              <option value="">All vehicles</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.plateNumber} • {vehicle.make} {vehicle.model}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="route-filter-driver-id">Driver</Label>
            <select
              id="route-filter-driver-id"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={draftFilters.driverId || ''}
              onChange={(event) => setDraftFilters((prev) => ({ ...prev, driverId: event.target.value }))}
            >
              <option value="">All drivers</option>
              {availableDrivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {(driver.name || 'Unknown')} • {driver.email}
                </option>
              ))}
            </select>
            {usersLookupErrorMessage ? (
              <p className="text-xs text-muted-foreground">Driver directory is temporarily unavailable: {usersLookupErrorMessage}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="route-filter-start-date">Start Date</Label>
            <Input
              id="route-filter-start-date"
              type="date"
              value={draftFilters.startDate || ''}
              onChange={(event) => setDraftFilters((prev) => ({ ...prev, startDate: event.target.value }))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="route-filter-end-date">End Date</Label>
            <Input
              id="route-filter-end-date"
              type="date"
              value={draftFilters.endDate || ''}
              onChange={(event) => setDraftFilters((prev) => ({ ...prev, endDate: event.target.value }))}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={resetFilters}>
              Reset
            </Button>
            <Button type="button" onClick={applyFilters} className="min-h-11 min-w-11">
              <Filter className="mr-2 h-4 w-4" />
              Apply Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Route Activity</CardTitle>
          <CardDescription>Most recent routes for the selected filters.</CardDescription>
        </CardHeader>
        <CardContent>
          {routes.length === 0 ? (
            <PageEmptyState
              title="No routes found"
              description={vehicles.length === 0 ? 'No assigned vehicles are available for new routes.' : 'Create a route entry or adjust filters to see results.'}
              action={
                <Button type="button" onClick={() => setIsCreateOpen(true)} disabled={!canCreate}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add first route
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Showing {rangeStart}-{rangeEnd} of {totalRows} routes
                </p>

                <div className="flex items-center gap-2">
                  <Label htmlFor="routes-page-size" className="text-xs text-muted-foreground">
                    Rows per page
                  </Label>
                  <select
                    id="routes-page-size"
                    className="flex h-9 rounded-md border border-input bg-background px-2 py-1 text-sm"
                    value={pageSize}
                    onChange={(event) => {
                      const nextSize = Number(event.target.value)
                      setPageSize(nextSize)
                      setCurrentPage(1)
                    }}
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border/80">
              <table className="min-w-full text-sm">
                <thead className="bg-secondary/40 text-left">
                  <tr>
                    <th className="px-4 py-3 font-semibold">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-left"
                        onClick={() => toggleSort('tripDate')}
                        aria-label={`Sort by date. ${getSortLabel('tripDate')}`}
                      >
                        Date
                        <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">Vehicle</th>
                    <th className="px-4 py-3 font-semibold">Driver</th>
                    <th className="px-4 py-3 font-semibold">Origin</th>
                    <th className="px-4 py-3 font-semibold">Destination</th>
                    <th className="px-4 py-3 font-semibold">Weather</th>
                    <th className="px-4 py-3 font-semibold">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-left"
                        onClick={() => toggleSort('distanceKm')}
                        aria-label={`Sort by distance. ${getSortLabel('distanceKm')}`}
                      >
                        Distance
                        <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-left"
                        onClick={() => toggleSort('efficiencyScore')}
                        aria-label={`Sort by efficiency. ${getSortLabel('efficiencyScore')}`}
                      >
                        Efficiency
                        <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRoutes.map((route: RouteLogResponse) => (
                    <tr key={route.id} className="border-t border-border/80">
                      <td className="px-4 py-3">{route.tripDate}</td>
                      <td className="px-4 py-3">{vehicleLabelById.get(route.vehicleId) || shortId(route.vehicleId)}</td>
                      <td className="px-4 py-3">
                        {route.driverId ? (
                          <div className="space-y-1">
                            <p>{driverLabelById.get(route.driverId) || shortId(route.driverId)}</p>
                            {driverProfilesById[route.driverId] ? (
                              <Badge className={trendBadgeClass(driverProfilesById[route.driverId].trend)}>
                                {trendLabel(driverProfilesById[route.driverId].trend)}
                              </Badge>
                            ) : null}
                          </div>
                        ) : (
                          'N/A'
                        )}
                      </td>
                      <td className="px-4 py-3">{route.originLabel || `${route.originLat.toFixed(4)}, ${route.originLng.toFixed(4)}`}</td>
                      <td className="px-4 py-3">{route.destinationLabel || `${route.destinationLat.toFixed(4)}, ${route.destinationLng.toFixed(4)}`}</td>
                      <td className="px-4 py-3">
                        {route.weatherCondition ? (
                          <p>
                            {weatherIcon(route.weatherCondition)} {route.weatherCondition}
                            {route.temperatureCelsius != null ? ` - ${route.temperatureCelsius.toFixed(0)}°C` : ''}
                          </p>
                        ) : (
                          <span className="text-muted-foreground">N/A</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{toOneDecimal(route.distanceKm)} km</td>
                      <td className="px-4 py-3">
                        <p>{toOneDecimal(route.efficiencyScore)}</p>
                        {(route.weatherCondition === 'Rainy' || route.weatherCondition === 'Thunderstorm') &&
                        route.efficiencyScore != null &&
                        route.efficiencyScore > 1.2 ? (
                          <p className="text-xs text-amber-700">⚠️ Score may be affected by weather conditions</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 border-destructive/50 text-destructive hover:bg-destructive/10"
                          disabled={!canDelete || deleteMutation.isPending}
                          title={canDelete ? 'Delete route log' : 'Only admins can delete routes'}
                          onClick={() => {
                            const confirmed = window.confirm('Delete this route log? This action cannot be undone.')
                            if (confirmed) {
                              void deleteMutation.mutateAsync(route.id)
                            }
                          }}
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={normalizedCurrentPage <= 1}
                  onClick={() => setCurrentPage(Math.max(1, normalizedCurrentPage - 1))}
                >
                  Previous
                </Button>
                <p className="text-sm text-muted-foreground">
                  Page {normalizedCurrentPage} of {totalPages}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={normalizedCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(Math.min(totalPages, normalizedCurrentPage + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isCreateOpen} onOpenChange={handleCreateOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto p-0">
          <DialogHeader>
            <DialogTitle>Add route</DialogTitle>
            <DialogDescription>Provide route coordinates and optional metadata.</DialogDescription>
          </DialogHeader>

          <div className="px-6 pb-6">
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit} noValidate>
              <div className="space-y-2">
                <Label htmlFor="vehicleId">Vehicle</Label>
                <select id="vehicleId" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...register('vehicleId')}>
                  <option value="">Select a vehicle</option>
                  {vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.plateNumber} • {vehicle.make} {vehicle.model}
                    </option>
                  ))}
                </select>
                {errors.vehicleId ? <p className="text-sm text-destructive">{errors.vehicleId.message}</p> : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="tripDate">Trip Date</Label>
                <Input id="tripDate" type="date" {...register('tripDate')} />
                {errors.tripDate ? <p className="text-sm text-destructive">{errors.tripDate.message}</p> : null}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="originLabel">Origin</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSearchingOrigin}
                    onClick={() => {
                      void searchSuggestions('origin')
                    }}
                  >
                    <Search className="mr-1 h-3.5 w-3.5" />
                    {isSearchingOrigin ? 'Searching...' : 'Find'}
                  </Button>
                </div>
                <Input id="originLabel" autoComplete="off" placeholder="Search place or address" {...register('originLabel')} />
                {errors.originLabel ? <p className="text-sm text-destructive">{errors.originLabel.message}</p> : null}
                {originSuggestions.length > 0 ? (
                  <div className="max-h-40 overflow-auto rounded-md border border-border/80">
                    <ul className="divide-y divide-border/70 text-sm">
                      {originSuggestions.map((suggestion) => (
                        <li key={`origin-${suggestion.label}-${suggestion.latitude}-${suggestion.longitude}`}>
                          <button
                            type="button"
                            className="w-full px-3 py-2 text-left hover:bg-secondary/40"
                            onClick={() => applySuggestion('origin', suggestion)}
                          >
                            {suggestion.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="destinationLabel">Destination</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSearchingDestination}
                    onClick={() => {
                      void searchSuggestions('destination')
                    }}
                  >
                    <Search className="mr-1 h-3.5 w-3.5" />
                    {isSearchingDestination ? 'Searching...' : 'Find'}
                  </Button>
                </div>
                <Input id="destinationLabel" autoComplete="off" placeholder="Search place or address" {...register('destinationLabel')} />
                {errors.destinationLabel ? <p className="text-sm text-destructive">{errors.destinationLabel.message}</p> : null}
                {destinationSuggestions.length > 0 ? (
                  <div className="max-h-40 overflow-auto rounded-md border border-border/80">
                    <ul className="divide-y divide-border/70 text-sm">
                      {destinationSuggestions.map((suggestion) => (
                        <li key={`destination-${suggestion.label}-${suggestion.latitude}-${suggestion.longitude}`}>
                          <button
                            type="button"
                            className="w-full px-3 py-2 text-left hover:bg-secondary/40"
                            onClick={() => applySuggestion('destination', suggestion)}
                          >
                            {suggestion.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="originLat">Origin Latitude</Label>
                <Input id="originLat" type="number" inputMode="decimal" step="0.0001" {...register('originLat')} />
                {errors.originLat ? <p className="text-sm text-destructive">{errors.originLat.message}</p> : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="originLng">Origin Longitude</Label>
                <Input id="originLng" type="number" inputMode="decimal" step="0.0001" {...register('originLng')} />
                {errors.originLng ? <p className="text-sm text-destructive">{errors.originLng.message}</p> : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="destinationLat">Destination Latitude</Label>
                <Input id="destinationLat" type="number" inputMode="decimal" step="0.0001" {...register('destinationLat')} />
                {errors.destinationLat ? <p className="text-sm text-destructive">{errors.destinationLat.message}</p> : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="destinationLng">Destination Longitude</Label>
                <Input id="destinationLng" type="number" inputMode="decimal" step="0.0001" {...register('destinationLng')} />
                {errors.destinationLng ? <p className="text-sm text-destructive">{errors.destinationLng.message}</p> : null}
                <p className="text-xs text-muted-foreground">Coordinates auto-fill after selecting a location, but remain editable.</p>
              </div>

              <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Origin map preview</Label>
                  {originMapEmbedUrl && originMapViewUrl ? (
                    <>
                      <div className="overflow-hidden rounded-md border border-border/80">
                        <iframe
                          title="Origin location map"
                          src={originMapEmbedUrl}
                          className="h-52 w-full"
                          loading="lazy"
                        />
                      </div>
                      <a
                        href={originMapViewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-primary underline underline-offset-2"
                      >
                        Open origin in OpenStreetMap
                      </a>
                    </>
                  ) : (
                    <p className="rounded-md border border-dashed border-border/80 p-3 text-xs text-muted-foreground">
                      Enter valid origin coordinates to preview the map.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>Destination map preview</Label>
                  {destinationMapEmbedUrl && destinationMapViewUrl ? (
                    <>
                      <div className="overflow-hidden rounded-md border border-border/80">
                        <iframe
                          title="Destination location map"
                          src={destinationMapEmbedUrl}
                          className="h-52 w-full"
                          loading="lazy"
                        />
                      </div>
                      <a
                        href={destinationMapViewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-primary underline underline-offset-2"
                      >
                        Open destination in OpenStreetMap
                      </a>
                    </>
                  ) : (
                    <p className="rounded-md border border-dashed border-border/80 p-3 text-xs text-muted-foreground">
                      Enter valid destination coordinates to preview the map.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="actualFuelUsedLiters">Actual Fuel Used (L)</Label>
                <Input id="actualFuelUsedLiters" type="number" inputMode="decimal" step="0.01" {...register('actualFuelUsedLiters')} />
                {errors.actualFuelUsedLiters ? <p className="text-sm text-destructive">{errors.actualFuelUsedLiters.message}</p> : null}
              </div>

              {canBrowseUsers ? (
                <div className="space-y-2">
                  <Label htmlFor="driverId">Driver</Label>
                  <select id="driverId" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...register('driverId')}>
                    <option value="">Select a driver</option>
                    {availableDrivers.map((driver) => (
                      <option key={driver.id} value={driver.id}>{driver.name || driver.email}</option>
                    ))}
                  </select>
                  {errors.driverId ? <p className="text-sm text-destructive">{errors.driverId.message}</p> : null}
                  {availableDrivers.length === 0 ? <p className="text-sm text-muted-foreground">No DRIVER accounts are available for assignment.</p> : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>Driver</Label>
                  <Input value={user?.email || 'Authenticated driver'} readOnly disabled />
                </div>
              )}

              <div className="sm:col-span-2 flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void calculateEstimate()
                  }}
                  disabled={
                    estimateMutation.isPending ||
                    !watchedVehicleId ||
                    !watchedOriginLat ||
                    !watchedOriginLng ||
                    !watchedDestinationLat ||
                    !watchedDestinationLng
                  }
                >
                  Calculate Estimate
                </Button>
              </div>

              {estimateResult ? (
                <div className="sm:col-span-2 rounded-md border border-border/70 bg-secondary/20 p-3 text-sm">
                  <p>📍 Distance: {toOneDecimal(estimateResult.distanceKm)} km  ⏱ Duration: ~{estimateResult.durationMin} min</p>
                  <p>⛽ Expected fuel: {toOneDecimal(estimateResult.expectedLiters)} L  💰 Estimated cost: {formatPhpCurrency(estimateResult.estimatedCost ?? 0)}</p>
                  <p className="text-muted-foreground">
                    Based on current {estimateResult.fuelType} price: {formatPhpCurrency(estimateResult.currentPricePerLiter)}/L
                  </p>
                </div>
              ) : null}

              {estimateErrorMessage ? (
                <p className="sm:col-span-2 text-sm text-destructive">{estimateErrorMessage}</p>
              ) : null}

              <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={closeCreateForm}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!canCreate || isSubmitting || createMutation.isPending} className="min-h-11">
                  <Save className="mr-2 h-4 w-4" />
                  Save Route
                </Button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
