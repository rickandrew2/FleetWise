import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MaintenanceStatusBadge, OdometerSummary } from '@/components/maintenance/maintenance-presenters'
import type { MaintenanceStatus, OdometerDataQuality } from '@/types/api'

describe('maintenance presentation', () => {
  it.each<[MaintenanceStatus, string]>([
    ['UPCOMING', 'Upcoming'],
    ['DUE_SOON', 'Due Soon'],
    ['DUE', 'Due'],
    ['OVERDUE', 'Overdue'],
    ['UNKNOWN', 'Unknown'],
  ])('renders %s as %s with readable text', (status, label) => {
    render(<MaintenanceStatusBadge status={status} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('distinguishes reported provenance and every caution data-quality state', () => {
    const qualities: Array<[OdometerDataQuality, string]> = [
      ['REGRESSION', 'Data quality: Mileage inconsistency'],
      ['INCONSISTENT', 'Data quality: Conflicting observations'],
      ['NO_DATA', 'Data quality: No usable reading'],
    ]
    const { rerender } = render(
      <OdometerSummary odometer={{
        valueKm: 52100,
        observationDate: '2026-11-20',
        source: 'REPORTED_FUEL_LOG',
        dataQuality: 'STALE',
      }} />,
    )
    expect(screen.getByText(/Driver-reported fuel log/)).toBeInTheDocument()
    expect(screen.getByText('Data quality: Outdated observation')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Odometer observation' })).not.toBeInTheDocument()

    for (const [quality, label] of qualities) {
      rerender(<OdometerSummary odometer={{
        valueKm: quality === 'NO_DATA' ? null : 52100,
        observationDate: quality === 'NO_DATA' ? null : '2026-11-20',
        source: quality === 'NO_DATA' ? 'NONE' : 'REPORTED_FUEL_LOG',
        dataQuality: quality,
      }} />)
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText('No reading available')).toBeInTheDocument()
    expect(screen.getByText('Data quality: No usable reading')).toBeInTheDocument()
  })
})
