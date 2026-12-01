import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LoginPage } from '@/pages/login-page'
import { useAuth } from '@/providers/auth-provider'

vi.mock('@/providers/auth-provider', () => ({
  useAuth: vi.fn(),
}))

const mockedUseAuth = vi.mocked(useAuth)

function renderLogin() {
  mockedUseAuth.mockReturnValue({
    isAuthenticated: false,
    isBootstrapping: false,
    user: null,
    login: vi.fn(),
    logout: vi.fn(),
    error: null,
    clearError: vi.fn(),
  })

  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  )
}

describe('LoginPage accessibility', () => {
  it('associates validation messages with invalid fields', async () => {
    renderLogin()
    const user = userEvent.setup()

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    const email = await screen.findByLabelText('Email')
    const password = screen.getByLabelText('Password')
    const emailError = screen.getByText('Please enter a valid email address')
    const passwordError = screen.getByText('Password must be at least 8 characters')

    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAttribute('aria-describedby', 'email-error')
    expect(emailError).toHaveAttribute('id', 'email-error')
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAttribute('aria-describedby', 'password-error')
    expect(passwordError).toHaveAttribute('id', 'password-error')
  })
})
