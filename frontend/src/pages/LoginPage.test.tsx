import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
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
    expect(screen.queryByText('Enter your credentials to access your workspace.')).not.toBeInTheDocument()
  })

  it('shows a stopgap forgot-password message next to the password label', () => {
    renderLoginPage()
    expect(
      screen.getByText('Forgot password? Contact your admin.'),
    ).toBeInTheDocument()
  })

  it('marks the two sign-in modes as tabs', () => {
    renderLoginPage()
    const tablist = screen.getByRole('tablist', { name: 'Sign-in method' })
    expect(tablist).toBeInTheDocument()
    const credentialsTab = screen.getByRole('tab', { name: 'Email / Password' })
    const tokenTab = screen.getByRole('tab', { name: 'Token' })
    expect(credentialsTab).toHaveAttribute('aria-selected', 'true')
    expect(tokenTab).toHaveAttribute('aria-selected', 'false')
    // Click the Token tab
    fireEvent.click(tokenTab)
    expect(credentialsTab).toHaveAttribute('aria-selected', 'false')
    expect(tokenTab).toHaveAttribute('aria-selected', 'true')
    // The tabpanel for Token should be accessible by its accessible name
    expect(screen.getByRole('tabpanel', { name: 'Token' })).toBeInTheDocument()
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
    // Left over from an earlier iSupply session: a password sign-in must not stay marked as one.
    useAuthStore.setState({ isIamSession: true })
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => {
      expect(useAuthStore.getState().token).toBe(mockToken)
      expect(useAuthStore.getState().user?.email).toBe(mockUser.email)
    })
    expect(useAuthStore.getState().isIamSession).toBe(false)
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
    const loginBody = capturedBody as unknown as Record<string, unknown>
    expect(loginBody.device_name).toMatch(/^Web Browser · [0-9a-f]{8}$/)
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

  // ── Stage reactions (ADR-023 §3.7) ─────────────────────────────────────────

  it('a wrong password shakes the card and keeps the error text', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByTestId('auth-card').className).toContain('card-shake'))
    expect(screen.getByText('The provided credentials are incorrect.')).toBeInTheDocument()
  })

  it('on success plays the eyelid light over the screen and still navigates', async () => {
    const animate = vi.fn<(keyframes: Keyframe[]) => { finished: Promise<void>; cancel: () => void }>(() => ({ finished: Promise.resolve(), cancel: () => {} }))
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true })
    try {
      const user = userEvent.setup()
      renderLoginPage()
      await user.type(screen.getByLabelText('Email'), 'test@example.com')
      await user.type(screen.getByLabelText('Password'), 'password123')
      await user.click(screen.getByRole('button', { name: 'Sign in' }))
      await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
      expect(animate.mock.calls.some((call) => JSON.stringify(call[0]).includes('inset(100% 0 0 0)'))).toBe(true)
      // The login page left, so the light fades onto the workspace and removes itself.
      await waitFor(() => expect(document.querySelector('[data-testid="login-light"]')).not.toBeInTheDocument())
    } finally {
      delete (HTMLElement.prototype as { animate?: unknown }).animate
    }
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

  it('says to wait when the email form is over the attempt limit', async () => {
    server.use(
      http.post(`${API}/auth/login`, () => HttpResponse.json({ message: 'Too Many Attempts.' }, { status: 429 })),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'test@example.com')
    await user.type(screen.getByLabelText('Password'), 'anything')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Too many tries. Wait 1 min.')).toBeInTheDocument()
  })

  it('renders the global error banner text at a light-theme-passing contrast (audit P0-5, text-destructive on bg-destructive/10 measured 3.88:1)', async () => {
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
    const banner = await screen.findByText('Service unavailable')
    expect(banner).toHaveClass('text-red-700', 'dark:text-destructive')
  })

  // ── Pending state ─────────────────────────────────────────────────────────

  it('shows "Signing in…" and disables the button while the request is in flight', async () => {
    // Use a controlled promise so the in-flight request always completes before teardown,
    // preventing the resolved token from contaminating the next test's auth store state.
    let resolveLogin!: () => void
    server.use(
      http.post(`${API}/auth/login`, () =>
        new Promise<Response>((resolve) => {
          resolveLogin = () =>
            resolve(HttpResponse.json({ user: mockUser, token: mockToken }) as Response)
        }),
      ),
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

    // Resolve the pending request so it doesn't contaminate the next test
    resolveLogin()
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  // ── Token tab ─────────────────────────────────────────────────────────────

  it('shows the Token tab and its textarea after clicking the Token tab', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    expect(screen.getByLabelText('Access Token')).toBeInTheDocument()
  })

  it('says where to find an access token', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    expect(screen.getByLabelText('Access Token')).toHaveAccessibleDescription(
      'From Profile → Access Token',
    )
  })

  it('navigates to /workspace after a valid token is entered', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), mockToken)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  it('signs in when Enter is pressed in the token field', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), `${mockToken}{Enter}`)
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  it('stores the token and user in authStore after token login', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), mockToken)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => {
      expect(useAuthStore.getState().token).toBe(mockToken)
      expect(useAuthStore.getState().user?.email).toBe(mockUser.email)
    })
  })

  it('sends the token and device_name to the login endpoint', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ user: mockUser, token: mockToken })
      }),
    )
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), mockToken)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(capturedBody).not.toBeNull())
    const loginBody = capturedBody as unknown as Record<string, unknown>
    expect(loginBody.token).toBe(mockToken)
    expect(loginBody.email).toBeUndefined()
    expect(loginBody.password).toBeUndefined()
    expect(typeof loginBody.device_name).toBe('string')
  })

  it('shows an error message when an invalid token returns a 422', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(
          {
            message: 'The provided token is invalid.',
            errors: { token: ['The provided token is invalid.'] },
          },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), 'invalid-token')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const banner = await screen.findByText('The provided token is invalid.')
    expect(banner).toHaveClass('text-red-700', 'dark:text-destructive')
  })

  it('says which token it wants when an API bearer token (id|secret) is rejected', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(
          {
            message: 'The provided token is invalid.',
            errors: { token: ['The provided token is invalid.'] },
          },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), '01jabc|s3cretBearerValue')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(
      await screen.findByText(
        'That looks like an API bearer token. Paste the access token from Profile → Access Token.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('The provided token is invalid.')).not.toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('That looks like an API bearer token.')
    const input = screen.getByLabelText('Access Token')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id)
  })

  it('says to wait when the Token tab is over the attempt limit', async () => {
    server.use(
      http.post(`${API}/auth/login`, () => HttpResponse.json({ message: 'Too Many Attempts.' }, { status: 429 })),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), 'some-token')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many tries. Wait 1 min.')
  })

  it('shows any other server failure on the Token tab', async () => {
    server.use(
      http.post(`${API}/auth/login`, () => HttpResponse.json({ message: 'Service unavailable' }, { status: 503 })),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), 'some-token')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Service unavailable')
  })

  it('shows a validation error when the token textarea is empty', async () => {
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(screen.getByText('Token cannot be empty.')).toBeInTheDocument(),
    )
  })

  it('shows "Validating…" and disables the button while the token request is in flight', async () => {
    let resolveLogin!: () => void
    server.use(
      http.post(`${API}/auth/login`, () =>
        new Promise<Response>((resolve) => {
          resolveLogin = () =>
            resolve(HttpResponse.json({ user: mockUser, token: mockToken }) as Response)
        }),
      ),
    )
    const user = userEvent.setup()
    renderLoginPage()
    await user.click(screen.getByRole('tab', { name: 'Token' }))
    await user.type(screen.getByLabelText('Access Token'), mockToken)
    void user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Validating/i })).toBeDisabled(),
    )
    resolveLogin()
    await waitFor(() => expect(screen.getByText('Workspace')).toBeInTheDocument())
  })

  // ── Admin contact copy / register link ────────────────────────────────────

  it('shows admin contact text when registration is disabled', async () => {
    server.use(
      http.get(`${API}/config`, () => HttpResponse.json({ registration_enabled: false })),
    )
    renderLoginPage()
    await waitFor(() =>
      expect(screen.getByText("Don't have an account? Contact your admin.")).toBeInTheDocument(),
    )
    expect(screen.queryByRole('link', { name: 'Create one' })).not.toBeInTheDocument()
  })

  it('shows a link to the register page when registration is enabled', async () => {
    server.use(
      http.get(`${API}/config`, () => HttpResponse.json({ registration_enabled: true })),
    )
    renderLoginPage()
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute(
        'href',
        '/register',
      ),
    )
    expect(
      screen.queryByText("Don't have an account? Contact your admin."),
    ).not.toBeInTheDocument()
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
