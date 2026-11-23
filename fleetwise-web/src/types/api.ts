export type UserRole = 'ADMIN' | 'FLEET_MANAGER' | 'DRIVER'

export interface LoginRequest {
  email: string
  password: string
}

export interface AuthResponse {
  token: string
  expiresInMs: number
  email: string
  role: UserRole
}

export interface MeResponse {
  status: 'authenticated'
  email: string
  role: UserRole
  userId: string
}

export interface UserSummaryResponse {
  id: string
  name: string | null
  email: string
  role: UserRole
}

export interface UserNotificationPreferencesResponse {
  accountEmail: string
  notificationEmail: string | null
  effectiveNotificationEmail: string
  emailNotificationsEnabled: boolean
}

export interface UpdateUserNotificationPreferencesRequest {
  emailNotificationsEnabled: boolean
  notificationEmail?: string | null
}

export interface ApiErrorResponse {
  timestamp?: string
  status?: number
  error?: string
  message?: string
  fieldErrors?: Record<string, string>
}

export interface DashboardSummaryResponse {
  monthToDateFuelCost: number
  fleetEfficiencyScore: number | null
  activeAlertsCount: number
}

export interface DashboardForecastResponse {
  projectedCost: number
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW'
  basedOnMonths: number
  priceUsed: number
  avgLitersPerMonth: number
}

export interface TopDriverResponse {
  driverId: string
  driverName: string
  averageEfficiencyScore: number | null
  routeCount: number
}

export interface CostTrendPointResponse {
  month: string
  totalCost: number
}

export interface VehicleResponse {
  id: string
  plateNumber: string
  make: string
  model: string
  year: number
  fuelType: string | null
  tankCapacityLiters: number | null
  epaVehicleId: number | null
  combinedMpg: number | null
  cityMpg: number | null
  highwayMpg: number | null
  assignedDriverId: string | null
  createdAt: string
}

export interface VehicleUpsertRequest {
  plateNumber: string
  make: string
  model: string
  year: number
  fuelType?: string | null
  tankCapacityLiters?: number | null
  epaVehicleId?: number | null
  assignedDriverId?: string | null
}

export type MaintenanceStatus = 'UPCOMING' | 'DUE_SOON' | 'DUE' | 'OVERDUE' | 'UNKNOWN'
export type OdometerSource = 'PRIVILEGED_SERVICE' | 'REPORTED_FUEL_LOG' | 'NONE'
export type OdometerDataQuality = 'RELIABLE' | 'STALE' | 'REGRESSION' | 'INCONSISTENT' | 'NO_DATA'

export interface OdometerSnapshotResponse {
  valueKm: number | null
  observationDate: string | null
  source: OdometerSource
  dataQuality: OdometerDataQuality
}

export interface MaintenanceScheduleResponse {
  id: string
  vehicleId: string
  maintenanceCode: string
  title: string
  intervalDays: number | null
  intervalKm: number | null
  nextDueDate: string | null
  nextDueOdometerKm: number | null
  dueSoonDays: number
  dueSoonKm: number
  active: boolean
  version: number
  createdBy: string
  createdAt: string
  updatedAt: string
  status: MaintenanceStatus
  dateStatus: MaintenanceStatus
  mileageStatus: MaintenanceStatus
  odometer: OdometerSnapshotResponse
}

export interface MaintenanceServiceRecordResponse {
  id: string
  scheduleId: string
  serviceDate: string
  odometerKm: number | null
  serviceCost: number | null
  provider: string | null
  notes: string | null
  completedBy: string
  createdAt: string
}

export interface MaintenanceScheduleFilters {
  vehicleId?: string
  active?: boolean
}

export interface MaintenanceScheduleCreateRequest {
  vehicleId: string
  maintenanceCode: string
  title: string
  intervalDays: number | null
  intervalKm: number | null
  nextDueDate: string | null
  nextDueOdometerKm: number | null
  dueSoonDays: number | null
  dueSoonKm: number | null
  active: boolean
}

export interface MaintenanceScheduleUpdateRequest {
  version: number
  title: string
  intervalDays: number | null
  intervalKm: number | null
  nextDueDate: string | null
  nextDueOdometerKm: number | null
  dueSoonDays: number
  dueSoonKm: number
}

export interface MaintenanceActivationRequest {
  version: number
  active: boolean
}

export interface MaintenanceCompletionRequest {
  version: number
  serviceDate: string
  odometerKm: number | null
  serviceCost: number | null
  provider: string | null
  notes: string | null
}

export interface MaintenanceCompletionResponse {
  schedule: MaintenanceScheduleResponse
  serviceRecord: MaintenanceServiceRecordResponse
}

export interface EpaLookupRequest {
  year: number
  make: string
  model: string
}

export interface EpaVehicleOptionResponse {
  epaVehicleId: number
  label: string
  combinedMpg: number | null
  fuelType: string | null
}

export interface LogQueryFilters {
  vehicleId?: string
  driverId?: string
  startDate?: string
  endDate?: string
}

export interface FuelLogResponse {
  id: string
  vehicleId: string
  driverId: string | null
  logDate: string
  odometerReadingKm: number | null
  litersFilled: number
  pricePerLiter: number
  totalCost: number
  stationName: string | null
  stationLat: number | null
  stationLng: number | null
  notes: string | null
  createdAt: string
}

export interface FuelLogUpsertRequest {
  vehicleId: string
  driverId?: string | null
  logDate: string
  odometerReadingKm?: number | null
  litersFilled: number
  pricePerLiter: number
  stationName?: string | null
  stationLat?: number | null
  stationLng?: number | null
  notes?: string | null
}

export interface FuelLogStatsResponse {
  totalLogs: number
  totalCost: number | null
  averageLitersPerLog: number | null
}

export type FuelPriceType = 'DIESEL' | 'GASOLINE_91' | 'GASOLINE_95' | 'DIESEL_PLUS'

export interface FuelPriceCurrentResponse {
  fuelType: FuelPriceType
  pricePerLiter: number
  effectiveDate: string
  source: string
  stale: boolean
}

export interface FuelPriceHistoryPointResponse {
  fuelType: FuelPriceType
  effectiveDate: string
  averagePricePerLiter: number
}

export interface FuelPriceManualEntryRequest {
  fuelType: FuelPriceType
  pricePerLiter: number
  brand?: string | null
}

export interface FuelPriceManualUpdateRequest {
  effectiveDate: string
  source: string
  entries: FuelPriceManualEntryRequest[]
}

export interface FuelPriceUpdateResultResponse {
  updatedRecords: number
  effectiveDate: string | null
  fallbackUsed: boolean
  message: string
}

export interface RouteLogResponse {
  id: string
  vehicleId: string
  driverId: string | null
  tripDate: string
  originLabel: string | null
  originLat: number
  originLng: number
  destinationLabel: string | null
  destinationLat: number
  destinationLng: number
  distanceKm: number | null
  estimatedDurationMin: number | null
  actualFuelUsedLiters: number | null
  expectedFuelLiters: number | null
  efficiencyScore: number | null
  weatherCondition: string | null
  temperatureCelsius: number | null
  createdAt: string
}

export interface RouteEstimateRequest {
  vehicleId: string
  originLat: number
  originLng: number
  destinationLat: number
  destinationLng: number
}

export interface LocationSuggestionResponse {
  label: string
  latitude: number
  longitude: number
}

export interface RouteEstimateResponse {
  distanceKm: number
  durationMin: number
  expectedLiters: number | null
  estimatedCost: number | null
  currentPricePerLiter: number
  vehicleName: string
  fuelType: string
}

export interface DriverEfficiencyProfileResponse {
  driverId: string
  avgScore30Days: number | null
  stdDev: number | null
  totalTrips: number
  trend: 'IMPROVING' | 'STABLE' | 'DECLINING'
}

export interface RouteLogUpsertRequest {
  vehicleId: string
  driverId?: string | null
  tripDate: string
  originLabel?: string | null
  originLat: number
  originLng: number
  destinationLabel?: string | null
  destinationLat: number
  destinationLng: number
  actualFuelUsedLiters?: number | null
}

export interface RouteLogStatsResponse {
  totalTrips: number
  totalDistanceKm: number
  averageEfficiencyScore: number | null
}

export type AlertType = 'OVERCONSUMPTION' | 'PERSONAL_ANOMALY' | 'HIGH_COST' | 'MAINTENANCE_DUE' | 'UNUSUAL_FILLUP'

export interface AlertResponse {
  id: string
  vehicleId: string | null
  driverId: string | null
  alertType: AlertType
  message: string
  thresholdValue: number | null
  actualValue: number | null
  isRead: boolean
  triggeredAt: string
}

export interface AlertUnreadCountResponse {
  unreadCount: number
}

export interface AlertQueryFilters {
  alertType?: AlertType | ''
  vehicleId?: string
  driverId?: string
  isRead?: boolean
}

export type ReportType = 'WEEKLY' | 'MONTHLY'
export type ReportStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED'

export interface ReportJobResponse {
  id: string
  reportType: ReportType
  status: ReportStatus
  filePath: string | null
  generatedAt: string | null
  createdAt: string
}

export interface GenerateReportRequest {
  reportType: ReportType
}

export interface DownloadedReport {
  blob: Blob
  filename: string
}
