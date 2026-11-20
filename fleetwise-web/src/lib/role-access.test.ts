import { describe, expect, it } from 'vitest'
import { defaultPathForRole } from '@/lib/access'
import { vehicleCollectionPathForRole } from '@/lib/api'

describe('role-aware frontend contracts', () => {
  it.each([
    ['ADMIN', '/api/vehicles'],
    ['FLEET_MANAGER', '/api/vehicles'],
    ['DRIVER', '/api/vehicles/assigned'],
  ] as const)('uses the correct vehicle endpoint for %s', (role, expectedPath) => {
    expect(vehicleCollectionPathForRole(role)).toBe(expectedPath)
  })

  it('sends drivers to an authorized data page and privileged users to the dashboard', () => {
    expect(defaultPathForRole('DRIVER')).toBe('/fuel-logs')
    expect(defaultPathForRole('ADMIN')).toBe('/dashboard')
    expect(defaultPathForRole('FLEET_MANAGER')).toBe('/dashboard')
  })
})
