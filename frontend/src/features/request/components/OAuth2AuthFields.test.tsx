import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, mockVariableOverrides, setMockVariableOverrides } from '@/test/handlers'
import { useOAuth2SignInStore, resetOAuth2SignInStore } from '@/stores/oauth2SignInStore'
import type { AuthConfig } from '@/lib/authInjector'
import { OAuth2AuthFields } from './OAuth2AuthFields'

const PROJECT_ID = 'proj-oauth2'
const TOKEN_URL = 'https://auth.example.com/token'

function renderFields(readOnly = false) {
  return renderWithProviders(
    <OAuth2AuthFields
      config={{ type: 'oauth2', token_url: TOKEN_URL, client_id: 'app', client_secret: '{{secret}}' }}
      onPatch={vi.fn()}
      suggestions={[]}
      projectId={PROJECT_ID}
      endpointId={null}
      fieldClassName="h-7"
      readOnly={readOnly}
    />,
  )
}

describe('OAuth2AuthFields — token controls', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it('shows the pending label while fetching, then that a token is stored', async () => {
    let release!: () => void
    server.use(
      http.post(TOKEN_URL, async () => {
        await new Promise<void>((resolve) => { release = resolve })
        return HttpResponse.json({ access_token: 'at-1' })
      }),
    )
    setMockVariableOverrides(PROJECT_ID, [{ key: 'secret', value: 's' }])
    const user = userEvent.setup()
    renderFields()
    await screen.findByText(/No token yet/)

    await user.click(screen.getByRole('button', { name: 'Get new token' }))

    expect(await screen.findByRole('button', { name: 'Getting token…' })).toBeDisabled()
    release()
    expect(await screen.findByText(/A token is stored/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear token' })).toBeEnabled()
    expect(mockVariableOverrides.find((o) => o.key === 'oauth2_access_token')?.value).toBe('at-1')
  })

  it("shows the provider's error in an alert when the fetch fails", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: 'invalid_client', error_description: 'Unknown client' }, { status: 400 })))
    setMockVariableOverrides(PROJECT_ID, [{ key: 'secret', value: 's' }])
    const user = userEvent.setup()
    renderFields()
    await screen.findByText(/No token yet/)

    await user.click(screen.getByRole('button', { name: 'Get new token' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Token request failed (400) — invalid_client: Unknown client')
  })

  it('Clear token deletes a stored token', async () => {
    setMockVariableOverrides(PROJECT_ID, [{ key: 'oauth2_access_token', value: 'old' }])
    const user = userEvent.setup()
    renderFields()
    await screen.findByText(/A token is stored/)

    await user.click(screen.getByRole('button', { name: 'Clear token' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear token' })).toBeDisabled())
    expect(screen.getByText(/No token yet/)).toBeInTheDocument()
    expect(mockVariableOverrides).toHaveLength(0)
  })

  it('read-only shows the token controls without the config fields', async () => {
    renderFields(true)

    expect(await screen.findByRole('button', { name: 'Get new token' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'OAuth2 token URL' })).not.toBeInTheDocument()
  })
})

describe('OAuth2AuthFields — grants', () => {
  const AUTH_CODE: AuthConfig = {
    type: 'oauth2',
    grant_type: 'authorization_code',
    auth_url: 'https://auth.example.com/authorize',
    token_url: TOKEN_URL,
    client_id: 'app',
  }

  function renderConfig(config: AuthConfig, onPatch = vi.fn()) {
    renderWithProviders(
      <OAuth2AuthFields config={config} onPatch={onPatch} suggestions={[]} projectId={PROJECT_ID} endpointId={null} fieldClassName="h-7" />,
    )
    return onPatch
  }

  beforeEach(() => {
    resetUIStore()
    resetOAuth2SignInStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it('chips a {{variable}} in a Workflow step only, leaving the request panel unchanged (WF-07)', () => {
    const props = {
      config: { type: 'oauth2' as const, token_url: '{{token_url}}', client_id: 'app' },
      onPatch: vi.fn(),
      suggestions: [],
      projectId: PROJECT_ID,
      endpointId: null,
      fieldClassName: 'h-6 text-[11px]',
    }
    const { unmount } = renderWithProviders(<OAuth2AuthFields {...props} context="step" />)
    expect(screen.getByText('{{token_url}}')).toBeInTheDocument()
    unmount()
    renderWithProviders(<OAuth2AuthFields {...props} context="request" />)
    expect(screen.queryByText('{{token_url}}')).not.toBeInTheDocument()
    expect(screen.getByLabelText('OAuth2 token URL')).toHaveValue('{{token_url}}')
  })

  it('switches the grant type', async () => {
    const user = userEvent.setup()
    const onPatch = renderConfig({ type: 'oauth2', token_url: TOKEN_URL })

    expect(screen.getByRole('button', { name: 'Client Credentials' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('combobox', { name: 'OAuth2 auth URL' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Authorization Code (PKCE)' }))

    expect(onPatch).toHaveBeenCalledWith({ grant_type: 'authorization_code' })
  })

  it("Authorization Code shows the auth URL and this build's callback URL to register", async () => {
    renderConfig(AUTH_CODE)

    expect(screen.getByRole('button', { name: 'Authorization Code (PKCE)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: 'OAuth2 auth URL' })).toBeInTheDocument()
    expect(screen.getByLabelText('OAuth2 callback URL')).toHaveTextContent('http://127.0.0.1/oauth2/callback')
    expect(screen.getByRole('button', { name: 'Copy callback URL' })).toBeInTheDocument()
    expect(screen.getByText(/Send opens the provider's sign-in first/)).toBeInTheDocument()
    expect(await screen.findByText(/Send has you sign in, then stores it/)).toBeInTheDocument()
  })

  it('shows a waiting sign-in with Cancel in the browser build', async () => {
    delete (window as { electronAPI?: unknown }).electronAPI
    renderConfig(AUTH_CODE)

    expect(screen.getByLabelText('OAuth2 callback URL')).toHaveTextContent(`${window.location.origin}/oauth2/callback`)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    act(() => useOAuth2SignInStore.getState().startSignIn('s-1'))

    expect(await screen.findByRole('status')).toHaveTextContent('Waiting for you to sign in — finish in the popup window')
    expect(screen.getByRole('button', { name: 'Cancel sign-in' })).toBeInTheDocument()
  })
})
