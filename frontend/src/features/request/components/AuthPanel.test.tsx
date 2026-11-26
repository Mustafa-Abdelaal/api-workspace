import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { server } from '@/test/server'
import { authAreasHandler, makeAuthArea, makeAuthLogin, mockUser, mockEndpoints, mockVariableOverrides } from '@/test/handlers'
import { AuthPanel } from './AuthPanel'
import type { Endpoint } from '@/types/endpoint'

const PROJECT_ID = mockEndpoints[0].project_id
const TAB_ID = 'tab-auth-test'

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    ...mockEndpoints[0],
    auth_type: 'none',
    auth_config: null,
    ...overrides,
  }
}

describe('AuthPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // authDrafts is module-scoped across this file's whole run (CLAUDE.md §9) — reset
    // per test so an earlier test's auth-type switch doesn't leak into this one's
    // assertion.
    useUIStore.setState((s) => ({ authDrafts: { ...s.authDrafts, [TAB_ID]: undefined as never } }))
  })

  // ── Auth type display ──────────────────────────────────────────────────────

  it('shows no-auth description for auth_type none', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByText(/No authentication headers will be sent/i)).toBeInTheDocument()
  })

  it('shows inherit description for auth_type inherit', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByText(/inherited from the project/i)).toBeInTheDocument()
  })

  it("names the project's default auth type in the inherited line", () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} tabId={TAB_ID} projectDefaultAuthType="bearer" />,
    )
    expect(screen.getByText(/inherited from the project's default auth \(Bearer Token\), set in/)).toBeInTheDocument()
  })

  it('names the area and login it inherits once the project has more than one login (ADR 039 §6)', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} tabId={TAB_ID} projectDefaultAuthType="bearer" inheritedLabel="Tenant API · Seller" />,
    )
    expect(screen.getByText(/^Inherits/)).toHaveTextContent(
      "Inherits Tenant API · Seller (Bearer Token), your active login for this endpoint, set in Project Settings → Auth.",
    )
  })

  it('turns the inherited name into a switch-login menu once the area is known (UX-auth-tab-switch-inline)', async () => {
    const seller = makeAuthLogin(PROJECT_ID, { id: 'login-seller', name: 'Seller', auth_type: 'bearer', token_variable_key: 'token_seller' })
    const buyer = makeAuthLogin(PROJECT_ID, { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer', token_variable_key: 'token_buyer' })
    const tenant = makeAuthArea(PROJECT_ID, { logins: [seller, buyer], active_login_id: seller.id })
    server.use(authAreasHandler(PROJECT_ID, [tenant]))
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} tabId={TAB_ID} projectDefaultAuthType="bearer" inheritedLabel="Everything else · Seller" inheritedAreaId={tenant.id} />,
    )
    expect(await screen.findByRole('button', { name: 'Everything else · Seller, switch login' })).toBeInTheDocument()
  })

  it('links the inherited auth to Project Settings → Auth (UX-settings-entry-hidden)', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    await user.click(screen.getByRole('button', { name: 'Project Settings → Auth' }))
    const state = useUIStore.getState()
    expect(state.openTabs.some((t) => t.type === 'project' && t.projectId === PROJECT_ID)).toBe(true)
    expect(state.activeProjectSettingsSubTab[PROJECT_ID]).toBe('auth')
  })

  it('shows Bearer token input for auth_type bearer', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  it('shows the OAuth2 Client Credentials fields and keeps a set secret masked until revealed', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'oauth2', auth_config: { type: 'oauth2', token_url: 'https://auth.test/token', client_secret: 'literal-secret' } })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
      />,
    )

    expect(screen.getByRole('combobox', { name: 'OAuth2 token URL' })).toHaveValue('https://auth.test/token')
    expect(screen.queryByRole('combobox', { name: 'OAuth2 client secret' })).not.toBeInTheDocument()
    expect(screen.queryByText('literal-secret')).not.toBeInTheDocument()
    expect(screen.getByText(/Everyone in this project can read a literal secret/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show client secret' }))
    expect(screen.getByRole('combobox', { name: 'OAuth2 client secret' })).toHaveValue('literal-secret')
  })

  it('shows a variable secret reference unmasked, with no literal-secret hint', () => {
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'oauth2', auth_config: { type: 'oauth2', client_secret: '{{client_secret}}' } })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
      />,
    )
    expect(screen.queryByText(/Everyone in this project can read a literal secret/)).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'OAuth2 client secret' })).toHaveValue('{{client_secret}}')
  })

  it('keeps a literal secret visible while it is being typed', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'oauth2', auth_config: { type: 'oauth2' } })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    await user.type(screen.getByRole('combobox', { name: 'OAuth2 client secret' }), 'abc')

    expect(screen.getByRole('combobox', { name: 'OAuth2 client secret' })).toHaveValue('abc')
  })

  it('switching to OAuth 2.0 drafts the type and shows where the token is stored', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AuthPanel endpoint={makeEndpoint()} projectId={PROJECT_ID} tabId={TAB_ID} />)

    await user.click(screen.getByRole('button', { name: 'OAuth 2.0' }))

    expect(useUIStore.getState().authDrafts[TAB_ID]?.authType).toBe('oauth2')
    expect(screen.getByText('{{oauth2_access_token}}')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Get new token/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Clear token/ })).toBeDisabled()
  })

  // ── Manual save lives in RequestPanel, not here (2026-08-30) ────────────────

  it('has no Save button of its own — persistence is a manual action in RequestPanel', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument()
  })

  it('shows Username and Password inputs for auth_type basic', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'basic' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('combobox', { name: 'Basic auth username' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Basic auth password' })).toBeInTheDocument()
  })

  it('shows key variable and header name inputs for auth_type api_key', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'api_key' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('combobox', { name: 'API key variable name' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'API key header name' })).toBeInTheDocument()
  })

  // ── Base URL toggle banner ─────────────────────────────────────────────────

  it('shows no banner when baseUrlDisabled is left unset', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.queryByText(/no auth will be sent/i)).not.toBeInTheDocument()
  })

  it('shows a warning banner explaining auth is suppressed when baseUrlDisabled is true', () => {
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'bearer' })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
        baseUrlDisabled
      />,
    )
    expect(screen.getByText(/no auth will be sent/i)).toBeInTheDocument()
    // The Bearer token fields are still there — the banner only says what's ON THE WIRE,
    // it doesn't block editing the endpoint's persisted Auth config.
    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  // ── Auth type selector ─────────────────────────────────────────────────────

  it('renders all five auth type buttons', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint()} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Inherit from Project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Basic Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'API Key' })).toBeInTheDocument()
  })

  it('exposes the selected auth type via aria-pressed, not color alone', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'No Auth' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('switching to Bearer Token reveals the token input', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))

    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  it('switching to Basic Auth reveals username and password inputs', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Basic Auth' }))

    expect(screen.getByRole('combobox', { name: 'Basic auth username' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Basic auth password' })).toBeInTheDocument()
  })

  // ── Masked literal tokens (UX-pasted-token-warning) ──────────────────────────

  it('masks a literal Bearer token and offers Move to my variable', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'bearer', auth_config: { type: 'bearer', token: 'abc123' } })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
      />,
    )
    expect(screen.queryByText('abc123')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Bearer token' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move to my variable' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Everyone on this project can read this' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Move to my variable' }))

    await waitFor(() =>
      expect(
        mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id })),
      ).toEqual([{ key: 'bearer_token', value: 'abc123', environment_id: null }]),
    )
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('{{bearer_token}}'),
    )
    expect(useUIStore.getState().authDrafts[TAB_ID]?.config.token).toBe('{{bearer_token}}')
  })

  it('masks a literal Basic password the same way', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'basic', auth_config: { type: 'basic', username: 'alice', password: 's3cret' } })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Basic auth username' })).toHaveValue('alice')
    expect(screen.queryByText('s3cret')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move to my variable' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Move to my variable' }))

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Basic auth password' })).toHaveValue('{{basic_password}}'),
    )
    await waitFor(() =>
      expect(
        mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id })),
      ).toEqual([{ key: 'basic_password', value: 's3cret', environment_id: null }]),
    )
  })

  // UX-scratchpad-auth-mask: a tab-only token (the quick request's Auth, a History tab's own token) is masked
  // while typing, with a Show button, and never offered Move to my variable (nothing is saved to share).
  it('masks a tab-only literal token while it is typed, with a Show button and no Move to my variable', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={null} projectId="" tabId={TAB_ID} allowedTypes={['none', 'bearer', 'basic', 'api_key']} savesToEndpoint={false} />,
    )
    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    const field = screen.getByRole('combobox', { name: 'Bearer token' })
    await user.type(field, 'abc123')

    // The same field, still focused: masking never takes the caret away mid-typing.
    expect(field).toHaveFocus()
    expect(field).toHaveValue('abc123')
    expect(field).toHaveAttribute('type', 'password')
    expect(screen.queryByRole('button', { name: 'Move to my variable' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Everyone on this project can read this' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show bearer token' }))
    expect(field).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Hide bearer token' }))
    expect(field).toHaveAttribute('type', 'password')
  })

  it('masks a tab-only Basic password the same way', () => {
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'basic', auth_config: { type: 'basic', username: 'alice', password: 's3cret' } })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
        savesToEndpoint={false}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Basic auth password' })).toHaveAttribute('type', 'password')
    expect(screen.getByRole('combobox', { name: 'Basic auth username' })).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Show basic auth password' })).toBeInTheDocument()
  })

  it('shows a tab-only {{variable}} token as typed, with no Show button', () => {
    renderWithProviders(
      <AuthPanel
        endpoint={makeEndpoint({ auth_type: 'bearer', auth_config: { type: 'bearer', token: '{{access_token}}' } })}
        projectId={PROJECT_ID}
        tabId={TAB_ID}
        savesToEndpoint={false}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveAttribute('type', 'text')
    expect(screen.queryByRole('button', { name: 'Show bearer token' })).not.toBeInTheDocument()
  })

  // ── Auth draft reporting ─────────────────────────────────────────────────────
  // The unsaved-changes dot is now derived centrally by RequestPanel from a
  // draft-vs-saved diff (lib/endpointDraftDiff.ts) rather than flagged here — this
  // only verifies AuthPanel still writes its own slice of that draft.

  it('writes the switched auth type into the shared auth draft immediately', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    expect(useUIStore.getState().authDrafts[TAB_ID]).toBeUndefined()

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))

    expect(useUIStore.getState().authDrafts[TAB_ID]?.authType).toBe('bearer')
  })

  // ── Draft survives unmount (2026-08-30 auto-save removal) ───────────────────
  // RequestPanel only mounts the active sub-tab's editor, so switching from Auth to
  // another sub-tab unmounts this component. Without a manual Save yet, the edit must
  // still be there when the user switches back — this is the exact regression the
  // authDrafts store field (unlike the pre-existing local useState it replaced) exists
  // to prevent.

  it('keeps an unsaved auth type/token edit after the component unmounts and remounts', async () => {
    const user = userEvent.setup()
    const endpoint = makeEndpoint({ auth_type: 'none' })
    const { unmount } = renderWithProviders(
      <AuthPanel endpoint={endpoint} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    await user.type(screen.getByRole('combobox', { name: 'Bearer token' }), 'my-literal-token')

    // Simulates switching away from the Auth sub-tab (RequestPanel unmounts it).
    unmount()

    // Simulates switching back — a fresh mount for the same tab, same (still
    // server-unchanged) endpoint prop. The literal token reopens masked.
    renderWithProviders(<AuthPanel endpoint={endpoint} projectId={PROJECT_ID} tabId={TAB_ID} />)

    expect(screen.getByRole('button', { name: 'Bearer Token' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Show bearer token' }))
    expect(screen.getByRole('combobox', { name: 'Bearer token' })).toHaveValue('my-literal-token')
  })

  // The Scratchpad has no endpoint: its Auth starts at No Auth and only offers a token of your own.
  it('works without an endpoint: starts at No Auth, offers only the allowed types and keeps the pick in the tab draft', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={null} projectId="" tabId={TAB_ID} allowedTypes={['none', 'bearer', 'basic', 'api_key']} savesToEndpoint={false} />,
    )
    expect(screen.getByRole('button', { name: 'No Auth' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Inherit from Project' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'OAuth 2.0' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    expect(useUIStore.getState().authDrafts[TAB_ID]?.authType).toBe('bearer')
  })
})
