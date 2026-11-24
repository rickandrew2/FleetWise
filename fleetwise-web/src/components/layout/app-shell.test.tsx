import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/layout/app-shell'
import { useAuth } from '@/providers/auth-provider'

vi.mock('@/providers/auth-provider', () => ({
  useAuth: vi.fn(),
}))

const mockedUseAuth = vi.mocked(useAuth)

describe('AppShell navigation', () => {
  function mockDriver() {
    mockedUseAuth.mockReturnValue({
      isAuthenticated: true,
      isBootstrapping: false,
      user: {
        status: 'authenticated',
        email: 'driver@fleetwise.test',
        role: 'DRIVER',
        userId: '550e8400-e29b-41d4-a716-446655440000',
      },
      login: vi.fn(),
      logout: vi.fn(),
      error: null,
      clearError: vi.fn(),
    })
  }

  function renderShell() {
    return render(
      <MemoryRouter initialEntries={['/fuel-logs']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/fuel-logs" element={<p>Fuel log content</p>} />
            <Route path="/maintenance" element={<p>Maintenance content</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
  }

  it('hides admin-only modules for DRIVER role', () => {
    mockDriver()

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/dashboard" element={<p>Dashboard Content</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument()
    expect(screen.queryByText('Vehicles')).not.toBeInTheDocument()
    expect(screen.queryByText('Reports')).not.toBeInTheDocument()
    expect(screen.getByText('Fuel Logs')).toBeInTheDocument()
    expect(screen.getByText('Maintenance')).toBeInTheDocument()
  })

  it('opens an accessible modal drawer, contains focus, closes with Escape, and restores trigger focus', async () => {
    mockDriver()
    renderShell()
    const user = userEvent.setup()
    const trigger = screen.getByRole('button', { name: 'Open navigation menu' })

    await user.click(trigger)

    const drawer = await screen.findByRole('dialog', { name: 'Navigation' })
    expect(drawer).toHaveAttribute('aria-modal', 'true')
    await waitFor(() => expect(drawer).toContainElement(document.activeElement as HTMLElement))

    const drawerLinks = within(drawer).getAllByRole('link')
    drawerLinks.at(-1)?.focus()
    await user.tab()
    expect(drawer).toContainElement(document.activeElement as HTMLElement)

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation' })).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
  })

  it('closes the drawer after navigation and exposes a working skip link', async () => {
    mockDriver()
    renderShell()
    const user = userEvent.setup()

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skipLink).toHaveAttribute('href', '#main-content')
    await user.click(skipLink)
    expect(document.querySelector('#main-content')).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }))
    const drawer = await screen.findByRole('dialog', { name: 'Navigation' })
    await user.click(within(drawer).getByRole('link', { name: 'Maintenance' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Navigation' })).not.toBeInTheDocument())
  })
})
