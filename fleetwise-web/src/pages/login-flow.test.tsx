import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginPage } from '@/pages/login-page'
import { AuthProvider } from '@/providers/auth-provider'

const apiMocks = vi.hoisted(() => ({
  clearToken: vi.fn(),
  getToken: vi.fn(),
  loginRequest: vi.fn(),
  meRequest: vi.fn(),
  parseApiError: vi.fn(),
  setToken: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  AUTH_EXPIRED_EVENT: 'fleetwise:auth-expired',
  ...apiMocks,
}))

vi.mock('@/lib/notify', () => ({ notifyInfo: vi.fn() }))

function renderLoginFlow() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<p>Authenticated home</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('login failure flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiMocks.getToken.mockReturnValue(null)
  })

  it('announces a generic invalid-credential error, clears it on edit, and permits retry', async () => {
    const rejectedLogin = new Error('sensitive authentication detail')
    apiMocks.loginRequest
      .mockRejectedValueOnce(rejectedLogin)
      .mockResolvedValueOnce({
        token: 'test-token',
        expiresInMs: 60_000,
        email: 'manager@fleetwise.test',
        role: 'FLEET_MANAGER',
      })
    apiMocks.parseApiError.mockImplementation((error) => (
      error === rejectedLogin
        ? { status: 401, message: 'Account exists but the supplied password is wrong.' }
        : { message: 'Unexpected error' }
    ))
    apiMocks.meRequest.mockResolvedValue({
      status: 'authenticated',
      email: 'manager@fleetwise.test',
      role: 'FLEET_MANAGER',
      userId: '550e8400-e29b-41d4-a716-446655440099',
    })
    renderLoginFlow()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Email'), 'manager@fleetwise.test')
    await user.type(screen.getByLabelText('Password'), 'WrongPass123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Invalid email or password.')
    expect(alert).not.toHaveTextContent('Account exists')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(apiMocks.setToken).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'StrongPass123')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Authenticated home')).toBeInTheDocument()
    expect(apiMocks.setToken).toHaveBeenCalledWith('test-token')
  })

  it('distinguishes a connectivity failure without exposing the raw error', async () => {
    const networkError = new Error('connect ECONNREFUSED 127.0.0.1:8080')
    apiMocks.loginRequest.mockRejectedValue(networkError)
    apiMocks.parseApiError.mockReturnValue({ message: networkError.message })
    renderLoginFlow()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Email'), 'manager@fleetwise.test')
    await user.type(screen.getByLabelText('Password'), 'StrongPass123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Unable to reach FleetWise. Check your connection and try again.')
    expect(alert).not.toHaveTextContent('ECONNREFUSED')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })
})
