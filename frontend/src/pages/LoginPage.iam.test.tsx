import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { LoginPage } from './LoginPage'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'

const API = 'http://localhost:8000/api'
const BUTTON = 'Login with iSupply'

type DesktopAuthorize = NonNullable<Window['electronAPI']>['oauth2Authorize']

function renderLoginPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/login'] } },
  )
}

function offerIam() {
  server.use(
    http.get(`${API}/config`, () =>
      HttpResponse.json({
        registration_enabled: false,
        iam_sso: { enabled: true, authorize_url: 'https://iam.test/oauth/authorize', client_id: 'postboy-client' },
      }),
    ),
  )
}

/** The desktop sign-in window: answers the redirect with the flow's own `state`. */
function desktopWindow(redirect: { code: string | null; error: string | null; error_description: string | null }) {
  const open = vi.fn<DesktopAuthorize>(async (authUrl) => ({
    state: new URL(authUrl).searchParams.get('state'),
    ...redirect,
  }))
  window.electronAPI!.oauth2Authorize = open
  return open
}

describe('LoginPage — Login with iSupply', () => {
  let original: DesktopAuthorize

  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    original = window.electronAPI!.oauth2Authorize
  })

  afterEach(() => {
    window.electronAPI!.oauth2Authorize = original
  })

  it('offers no iSupply button while the server has it off', async () => {
    renderLoginPage()
    await screen.findByText(/Don't have an account/)
    expect(screen.queryByRole('button', { name: BUTTON })).not.toBeInTheDocument()
  })

  it('signs in with PKCE in the iam window and stores the session', async () => {
    offerIam()
    const open = desktopWindow({ code: 'auth-code', error: null, error_description: null })
    let body: Record<string, string> = {}
    server.use(
      http.post(`${API}/auth/iam/exchange`, async ({ request }) => {
        body = (await request.json()) as Record<string, string>
        return HttpResponse.json({ user: mockUser, token: mockToken, access_token: 'access' })
      }),
    )
    renderLoginPage()

    await userEvent.click(await screen.findByRole('button', { name: BUTTON }))

    await screen.findByText('Workspace')
    expect(useAuthStore.getState().token).toBe(mockToken)
    expect(useAuthStore.getState().isIamSession).toBe(true)

    const [authUrl, redirectUri, purpose] = open.mock.calls[0]
    const params = new URL(authUrl).searchParams
    expect(authUrl.startsWith('https://iam.test/oauth/authorize?')).toBe(true)
    expect(params.get('response_type')).toBe('code')
    expect(params.get('client_id')).toBe('postboy-client')
    expect(params.get('scope')).toBe('profile')
    expect(params.get('code_challenge_method')).toBe('S256')
    expect(params.get('redirect_uri')).toBe('http://127.0.0.1/oauth2/callback')
    expect(redirectUri).toBe('http://127.0.0.1/oauth2/callback')
    expect(purpose).toBe('iam')
    expect(body).toMatchObject({ code: 'auth-code', redirect_uri: 'http://127.0.0.1/oauth2/callback' })

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.code_verifier))
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(params.get('code_challenge')).toBe(challenge)
  })

  it("shows IAM's reason when it denies access", async () => {
    offerIam()
    desktopWindow({ code: null, error: 'access_denied', error_description: 'No access grant' })
    renderLoginPage()

    await userEvent.click(await screen.findByRole('button', { name: BUTTON }))

    expect(await screen.findByRole('alert')).toHaveTextContent('access_denied: No access grant')
    expect(useAuthStore.getState().token).toBeNull()
  })

  it('says to wait when iSupply sign-in is over the attempt limit', async () => {
    offerIam()
    desktopWindow({ code: 'auth-code', error: null, error_description: null })
    server.use(
      http.post(`${API}/auth/iam/exchange`, () => HttpResponse.json({ message: 'Too Many Attempts.' }, { status: 429 })),
    )
    renderLoginPage()

    await userEvent.click(await screen.findByRole('button', { name: BUTTON }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many tries. Wait 1 min.')
  })

  it("shows the server's refusal and stays on the page", async () => {
    offerIam()
    desktopWindow({ code: 'auth-code', error: null, error_description: null })
    server.use(
      http.post(`${API}/auth/iam/exchange`, () =>
        HttpResponse.json({ message: 'Invalid', errors: { iam: ['iSupply sign-in failed. Try again.'] } }, { status: 422 }),
      ),
    )
    renderLoginPage()

    await userEvent.click(await screen.findByRole('button', { name: BUTTON }))

    expect(await screen.findByRole('alert')).toHaveTextContent('iSupply sign-in failed. Try again.')
    await waitFor(() => expect(screen.getByRole('button', { name: BUTTON })).toBeEnabled())
    expect(useAuthStore.getState().token).toBeNull()
  })
})

describe('LoginPage — Login with iSupply in the browser', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    // `test/setup.ts` puts the desktop stub back before the next test.
    delete (window as { electronAPI?: unknown }).electronAPI
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('waits on a popup that returns to this origin, and can be cancelled', async () => {
    offerIam()
    const popup = { opener: window, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    renderLoginPage()

    await userEvent.click(await screen.findByRole('button', { name: BUTTON }))

    expect(await screen.findByRole('button', { name: 'Waiting for iSupply…' })).toBeDisabled()
    await waitFor(() => expect(popup.location.href).not.toBe(''))
    expect(new URL(popup.location.href).searchParams.get('redirect_uri')).toBe(`${window.location.origin}/oauth2/callback`)

    await userEvent.click(screen.getByRole('button', { name: 'Cancel iSupply sign-in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in was cancelled')
    expect(screen.getByRole('button', { name: BUTTON })).toBeEnabled()
    expect(popup.close).toHaveBeenCalled()
    expect(useAuthStore.getState().token).toBeNull()
  })
})
