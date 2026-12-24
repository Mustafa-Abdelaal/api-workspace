import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'
import { RegisterPage } from './RegisterPage'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const API = 'http://localhost:8000/api'

function renderRegisterPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
      <Route path="/login" element={<div>Login Page</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/register'] } },
  )
}

describe('RegisterPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    localStorage.clear()
    vi.mocked(toast.success).mockClear()
  })

  // ── Registration gate ─────────────────────────────────────────────────────

  it('redirects to /login when the backend reports registration_enabled: false', async () => {
    server.use(
      http.get(`${API}/config`, () => HttpResponse.json({ registration_enabled: false })),
    )
    renderRegisterPage()
    await waitFor(() => expect(screen.getByText('Login Page')).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Create account' })).not.toBeInTheDocument()
  })

  // ── Rendering ─────────────────────────────────────────────────────────────

  it('renders the create-account heading and all four form fields', async () => {
    renderRegisterPage()
    expect(await screen.findByLabelText('Name')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirm password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
  })

  it('shows a link to the login page', async () => {
    renderRegisterPage()
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
  })

  it('shows a "Must be at least 8 characters" caption under the password field', async () => {
    renderRegisterPage()
    expect(await screen.findByText('Must be at least 8 characters.')).toBeInTheDocument()
  })

  it('shows a terms-of-service trust line with non-navigating stub links', async () => {
    const user = userEvent.setup()
    renderRegisterPage()
    expect(await screen.findByText(/By creating an account, you agree to our/)).toBeInTheDocument()
    const termsLink = screen.getByRole('link', { name: 'Terms of Service' })
    const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' })
    expect(termsLink).toBeInTheDocument()
    expect(privacyLink).toBeInTheDocument()
    await user.click(termsLink)
    // Clicking the stub link does not navigate away from the registration form
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument()
  })

  // ── Already-authenticated redirect ────────────────────────────────────────

  it('redirects to /workspace when already authenticated', () => {
    useAuthStore.setState({ token: 'existing-token', user: mockUser })
    renderRegisterPage()
    expect(screen.getByText('Workspace')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Create account' })).not.toBeInTheDocument()
  })

  // ── Happy path ────────────────────────────────────────────────────────────

  it('navigates to /workspace on successful registration', async () => {
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  it('stores token and user in authStore after successful registration', async () => {
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => {
      expect(useAuthStore.getState().token).toBe(mockToken)
      expect(useAuthStore.getState().user?.email).toBe(mockUser.email)
    })
  })

  it('shows a welcome toast with the registered name on successful registration', async () => {
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(expect.stringContaining(mockUser.name)),
    )
  })

  it('sends password_confirmation in the registration request payload', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/auth/register`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
      }),
    )
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(capturedBody).not.toBeNull())
    const registerBody = capturedBody as unknown as Record<string, unknown>
    expect(registerBody.name).toBe('Alice')
    expect(registerBody.password_confirmation).toBe('password123')
  })

  // ── Client-side validation (blocks submit before hitting the network) ──────

  it('blocks submission and shows required-field errors when the form is empty', async () => {
    let calls = 0
    server.use(
      http.post(`${API}/auth/register`, () => {
        calls++
        return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.click(await screen.findByRole('button', { name: 'Create account' }))
    await waitFor(() => {
      expect(screen.getByText('The name field is required.')).toBeInTheDocument()
      expect(screen.getByText('The email field is required.')).toBeInTheDocument()
      expect(screen.getByText('The password field is required.')).toBeInTheDocument()
    })
    expect(calls).toBe(0)
  })

  it('treats a whitespace-only name as empty (required-field validation)', async () => {
    let calls = 0
    server.use(
      http.post(`${API}/auth/register`, () => {
        calls++
        return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), '   ')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(screen.getByText('The name field is required.')).toBeInTheDocument(),
    )
    expect(calls).toBe(0)
  })

  it('blocks submission when the password is under 8 characters', async () => {
    let calls = 0
    server.use(
      http.post(`${API}/auth/register`, () => {
        calls++
        return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(
        screen.getByText('The password field must be at least 8 characters.'),
      ).toBeInTheDocument(),
    )
    expect(calls).toBe(0)
  })

  it('blocks submission when password confirmation does not match', async () => {
    let calls = 0
    server.use(
      http.post(`${API}/auth/register`, () => {
        calls++
        return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password124')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(screen.getByText('The password confirmation does not match.')).toBeInTheDocument(),
    )
    expect(calls).toBe(0)
  })

  // ── 422 field-level errors ─────────────────────────────────────────────────

  it('displays all required-field errors when the form is submitted empty', async () => {
    server.use(
      http.post(`${API}/auth/register`, () =>
        HttpResponse.json(
          {
            message: 'The given data was invalid.',
            errors: {
              name: ['The name field is required.'],
              email: ['The email field is required.'],
              password: ['The password field is required.'],
            },
          },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.click(await screen.findByRole('button', { name: 'Create account' }))
    await waitFor(() => {
      expect(screen.getByText('The name field is required.')).toBeInTheDocument()
      expect(screen.getByText('The email field is required.')).toBeInTheDocument()
      expect(screen.getByText('The password field is required.')).toBeInTheDocument()
    })
  })

  it('marks fields as aria-invalid when they have 422 errors', async () => {
    server.use(
      http.post(`${API}/auth/register`, () =>
        HttpResponse.json(
          { message: 'Validation error', errors: { email: ['Email already taken.'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'taken@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true'),
    )
  })

  it('does not navigate away on 422 — form stays visible', async () => {
    server.use(
      http.post(`${API}/auth/register`, () =>
        HttpResponse.json(
          { message: 'Validation error', errors: { email: ['Email already taken.'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'taken@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(screen.getByText('Email already taken.')).toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument()
  })

  // ── Generic error banner ──────────────────────────────────────────────────

  it('shows a global error banner for non-422 server failures', async () => {
    server.use(
      http.post(`${API}/auth/register`, () =>
        HttpResponse.json({ message: 'Registration temporarily unavailable' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    const banner = await screen.findByText('Registration temporarily unavailable')
    expect(banner).toHaveClass('text-red-700', 'dark:text-destructive')
  })

  it('says to wait when registering is over the attempt limit', async () => {
    server.use(
      http.post(`${API}/auth/register`, () => HttpResponse.json({ message: 'Too Many Attempts.' }, { status: 429 })),
    )
    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Too many tries. Wait 1 min.')).toBeInTheDocument()
  })

  // ── Pending state ─────────────────────────────────────────────────────────

  it('shows "Creating account…" and disables the button while in flight', async () => {
    // Use a controlled promise — not delay() — so the request always resolves before
    // teardown and cannot leak a token write into subsequent tests' auth store state.
    let resolveRegister!: () => void
    server.use(
      http.post(`${API}/auth/register`, () =>
        new Promise<Response>((resolve) => {
          resolveRegister = () =>
            resolve(
              HttpResponse.json(
                { user: mockUser, token: mockToken },
                { status: 201 },
              ) as Response,
            )
        }),
      ),
    )

    const user = userEvent.setup()
    renderRegisterPage()
    await user.type((await screen.findByLabelText('Name')), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.type(screen.getByLabelText('Confirm password'), 'password123')

    // Fire without awaiting so we can observe the in-flight state
    void user.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Creating account/i })).toBeDisabled(),
    )

    // Resolve the pending request so it doesn't leave an open fetch after teardown
    resolveRegister()
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })
})
