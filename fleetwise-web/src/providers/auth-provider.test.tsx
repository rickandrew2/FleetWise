import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '@/providers/auth-provider'
import { AUTH_EXPIRED_EVENT } from '@/lib/api'
import type { MeResponse } from '@/types/api'

const apiMocks = vi.hoisted(() => ({
  clearToken: vi.fn(),
  getToken: vi.fn(),
  loginRequest: vi.fn(),
  meRequest: vi.fn(),
  parseApiError: vi.fn(),
  setToken: vi.fn(),
}))

const notifyInfo = vi.hoisted(() => vi.fn())

vi.mock('@/lib/api', () => ({
  AUTH_EXPIRED_EVENT: 'fleetwise:auth-expired',
  ...apiMocks,
}))

vi.mock('@/lib/notify', () => ({ notifyInfo }))

const manager: MeResponse = {
  status: 'authenticated',
  email: 'manager@fleetwise.test',
  role: 'FLEET_MANAGER',
  userId: '550e8400-e29b-41d4-a716-446655440099',
}

const driver: MeResponse = {
  status: 'authenticated',
  email: 'driver@fleetwise.test',
  role: 'DRIVER',
  userId: '550e8400-e29b-41d4-a716-446655440002',
}

function AuthHarness() {
  const { user, isBootstrapping, login, logout } = useAuth()

  if (isBootstrapping) {
    return <p>Bootstrapping</p>
  }

  return (
    <div>
      <p>{user ? `${user.role}:${user.userId}` : 'Signed out'}</p>
      <button type="button" onClick={() => void login({ email: 'user@fleetwise.test', password: 'StrongPass123' })}>
        Sign in
      </button>
      <button type="button" onClick={() => void logout()}>Sign out</button>
    </div>
  )
}

function renderProvider() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider><AuthHarness /></AuthProvider>
      </QueryClientProvider>,
    ),
  }
}

describe('AuthProvider query-cache isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiMocks.getToken.mockReturnValue(null)
    apiMocks.loginRequest.mockResolvedValue({
      token: 'test-token',
      expiresInMs: 60_000,
      email: manager.email,
      role: manager.role,
    })
    apiMocks.parseApiError.mockImplementation((error) => error)
  })

  it('removes manager data, cancels prior-session work, and starts a driver session without cached maintenance data', async () => {
    apiMocks.meRequest.mockResolvedValueOnce(manager).mockResolvedValueOnce(driver)
    const { queryClient } = renderProvider()
    const user = userEvent.setup()
    expect(await screen.findByText('Signed out')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(`FLEET_MANAGER:${manager.userId}`)).toBeInTheDocument()

    const managerListKey = ['maintenance', 'schedules', manager.role, manager.userId]
    const managerDetailKey = ['maintenance', 'schedule', 'schedule-id', manager.role, manager.userId]
    const managerHistoryKey = ['maintenance', 'history', 'schedule-id', manager.role, manager.userId]
    queryClient.setQueryData(managerListKey, [{ title: 'Manager schedule' }])
    queryClient.setQueryData(managerDetailKey, { title: 'Manager detail' })
    queryClient.setQueryData(managerHistoryKey, [{ notes: 'Manager history' }])

    let resolvePreviousSession!: (value: { title: string }) => void
    const previousSessionPromise = new Promise<{ title: string }>((resolve) => {
      resolvePreviousSession = resolve
    })
    const inFlight = queryClient.fetchQuery({
      queryKey: ['maintenance', 'schedule', 'in-flight', manager.role, manager.userId],
      queryFn: () => previousSessionPromise,
    })
    void inFlight.catch(() => undefined)

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByText('Signed out')).toBeInTheDocument()
    await waitFor(() => expect(queryClient.getQueryCache().getAll()).toHaveLength(0))

    resolvePreviousSession({ title: 'Late manager result' })
    await inFlight.catch(() => undefined)
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(`DRIVER:${driver.userId}`)).toBeInTheDocument()
    expect(queryClient.getQueryData(managerListKey)).toBeUndefined()
    expect(queryClient.getQueryData(managerDetailKey)).toBeUndefined()
    expect(queryClient.getQueryData(managerHistoryKey)).toBeUndefined()
  })

  it('clears protected cached data when the API reports authentication expiry', async () => {
    apiMocks.meRequest.mockResolvedValueOnce(manager)
    const { queryClient } = renderProvider()
    const user = userEvent.setup()
    expect(await screen.findByText('Signed out')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(`FLEET_MANAGER:${manager.userId}`)).toBeInTheDocument()
    queryClient.setQueryData(['maintenance', 'schedules', manager.role, manager.userId], [{ title: 'Private' }])

    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))

    expect(await screen.findByText('Signed out')).toBeInTheDocument()
    await waitFor(() => expect(queryClient.getQueryCache().getAll()).toHaveLength(0))
    expect(notifyInfo).toHaveBeenCalledWith('Your session expired. Please sign in again.')
  })
})
