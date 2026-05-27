import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, delay } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { LoginPage } from './LoginPage'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'

const API = 'http://localhost:8000/api'

function renderLoginPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
      <Route path="/register" element={<div>Register Page</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/login'] } },
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    localStorage.clear()
  })

  // ── Rendering ────────────────────────────────────────────────────────────

  it('renders the sign-in heading and form fields', () => {
    renderLoginPage()
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('shows a link to the register page', () => {
    renderLoginPage()
    expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register')
  })

  // ── Already-authenticated redirect ────────────────────────────────────────

  it('redirects to /workspace immediately when the user is already authenticated', () => {
    useAuthStore.setState({ token: 'existing-token', user: mockUser })
    renderLoginPage()
    expect(screen.getByText('Workspace')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  // ── Happy path ────────────────────────────────────────────────────────────

  it('navigates to /workspace on successful login', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  it('stores the token and user in authStore after successful login', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => {
      expect(useAuthStore.getState().token).toBe(mockToken)
      expect(useAuthStore.getState().user?.email).toBe(mockUser.email)
    })
  })

  it('sends the device_name field in the login request payload', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ user: mockUser, token: mockToken })
      }),
    )
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect(typeof capturedBody?.device_name).toBe('string')
    expect((capturedBody?.device_name as string).length).toBeGreaterThan(0)
  })

  // ── 422 field-level errors ────────────────────────────────────────────────

  it('displays field-level error text from a 422 response', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(
        screen.getByText('The provided credentials are incorrect.'),
      ).toBeInTheDocument(),
    )
  })

  it('marks the email input as aria-invalid when the email field has an error', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true'),
    )
  })

  it('does not navigate away on 422 — form stays visible', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(screen.getByText('The provided credentials are incorrect.')).toBeInTheDocument(),
    )
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })

  // ── Generic (non-422) error banner ────────────────────────────────────────

  it('shows a global error banner for non-422 server failures', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json({ message: 'Service unavailable' }, { status: 503 }),
      ),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'anything')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(screen.getByText('Service unavailable')).toBeInTheDocument(),
    )
  })

  // ── Pending state ─────────────────────────────────────────────────────────

  it('shows "Signing in…" and disables the button while the request is in flight', async () => {
    server.use(
      http.post(`${API}/auth/login`, async () => {
        await delay(300)
        return HttpResponse.json({ user: mockUser, token: mockToken })
      }),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')

    // Fire without awaiting so we can observe the in-flight state
    void user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Signing in/i })).toBeDisabled(),
    )
  })

  // ── Error state reset ────────────────────────────────────────────────────

  it('clears previous field errors on a new submission attempt', async () => {
    const user = userEvent.setup()
    renderLoginPage()

    // First attempt — bad password
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(screen.getByText('The provided credentials are incorrect.')).toBeInTheDocument(),
    )

    // Second attempt — correct password
    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() =>
      expect(
        screen.queryByText('The provided credentials are incorrect.'),
      ).not.toBeInTheDocument(),
    )
  })
})
