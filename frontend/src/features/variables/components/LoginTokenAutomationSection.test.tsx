import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import type { Endpoint } from '@/types/endpoint'
import type { EnvironmentAuthConfig } from '@/types/variable'
import type { AuthLogin } from '@/types/authArea'
import type { Project } from '@/types/project'
import { LoginTokenAutomationSection } from './LoginTokenAutomationSection'

const API = 'http://localhost:8000/api'

function mockProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-1',
    name: 'Test Project',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'owner',
    // The server's role default (ADR 025); pass my_can_edit to model an override.
    my_can_edit: overrides.my_role === undefined || overrides.my_role === 'owner' || overrides.my_role === 'backend',
    member_count: 1,
    is_verified: false,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

const loginEndpoint: Endpoint = {
  id: 'endpoint-login',
  project_id: 'proj-1',
  folder_id: null,
  order: 0,
  resource_id: null,
  request_schema_id: null,
  response_shape: 'single',
  response_wrapped: true,
  method: 'POST',
  path: '/login',
  name: 'Login',
  description: null,
  auth_type: 'none',
  auth_config: null,
  query_params: null,
  headers: null,
  body: null,
  body_mode: null,
  path_params: null,
  is_local: false,
  source: null,
  created_at: '',
  updated_at: '',
}

function makeConfig(overrides: Partial<EnvironmentAuthConfig> = {}): EnvironmentAuthConfig {
  return {
    id: 'auth-cfg-env-1',
    environment_id: 'env-1',
    login_endpoint_id: null,
    login_endpoint_detached_from: null,
    token_path: null,
    username: null,
    password: null,
    username_field: 'username',
    password_field: 'password',
    token_variable_key: 'token',
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function makeLogin(overrides: Partial<AuthLogin> = {}): AuthLogin {
  return {
    id: 'login-1',
    auth_area_id: 'area-default',
    name: 'Default',
    position: 0,
    auth_type: 'none',
    auth_config: null,
    login_endpoint_id: null,
    login_endpoint_detached_from: null,
    token_path: null,
    username: null,
    password: null,
    username_field: 'username',
    password_field: 'password',
    token_variable_key: 'token',
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function mockEndpoints() {
  server.use(
    http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [loginEndpoint] })),
  )
}

function mockResources() {
  server.use(http.get(`${API}/projects/proj-1/resources`, () => HttpResponse.json({ data: [] })))
}

function mockAuthConfig(config: EnvironmentAuthConfig) {
  server.use(http.get(`${API}/environments/env-1/auth-config`, () => HttpResponse.json({ data: config })))
}

// `useGoverningEnvironment` (F-V3) only treats `activeEnvironmentId` as governing when
// it's actually a member of `project.id`'s own environment list — every test in this
// file sets `activeEnvironmentId` directly, so both env-1 and env-2 (the environment
// the "changes" test switches to) need to be registered as proj-1's members.
function mockEnvironments() {
  server.use(
    http.get(`${API}/projects/proj-1/environments`, () =>
      HttpResponse.json({
        data: [
          { id: 'env-1', project_id: 'proj-1', name: 'Env 1', is_active: true, created_at: '', updated_at: '' },
          { id: 'env-2', project_id: 'proj-1', name: 'Env 2', is_active: false, created_at: '', updated_at: '' },
        ],
      }),
    ),
  )
}

function renderSection(
  project: Project,
  canEdit = true,
  login: AuthLogin = makeLogin(),
  sendsToday = true,
) {
  return renderWithProviders(
    <LoginTokenAutomationSection project={project} login={login} canEdit={canEdit} sendsToday={sendsToday} />,
  )
}

/** Captures the body of the login's PUT and answers with `response`. */
function captureLoginPut(response: AuthLogin = makeLogin()) {
  const captured: { body: unknown } = { body: null }
  server.use(
    http.put(`${API}/auth-logins/login-1`, async ({ request }) => {
      captured.body = await request.json()
      return HttpResponse.json({ data: response })
    }),
  )
  return captured
}

describe('LoginTokenAutomationSection', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    mockEndpoints()
    mockResources()
    mockEnvironments()
    mockAuthConfig(makeConfig())
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('edits the setup with no environment active, and says Refresh Token needs one', async () => {
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id }))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('POST /login'))
    expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeDisabled()
    expect(screen.getByText('Pick an environment in the top bar to log in now with Refresh Token.')).toBeInTheDocument()
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('loads the default config and lists project endpoints in the Login Endpoint picker', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeEnabled())
    expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('')

    await userEvent.setup().click(screen.getByRole('combobox', { name: 'Login Endpoint' }))
    expect(await screen.findByRole('option', { name: /POST \/login/ })).toHaveTextContent('Login')
  })

  it('filters the Login Endpoint picker by path, so a large project stays navigable', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    server.use(
      http.get(`${API}/projects/proj-1/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...loginEndpoint, id: 'endpoint-users', method: 'GET', path: '/users', name: 'List users' },
            loginEndpoint,
          ],
        }),
      ),
    )
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeEnabled())
    await user.type(screen.getByRole('combobox', { name: 'Login Endpoint' }), '/log')

    expect(await screen.findByRole('option', { name: /POST \/login/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /GET \/users/ })).not.toBeInTheDocument()
  })

  it('leaves local-only endpoints out of the Login Endpoint picker, since the setup is shared (ADR 039)', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    server.use(
      http.get(`${API}/projects/proj-1/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...loginEndpoint, id: 'endpoint-mine', path: '/me/login', name: 'My login', is_local: true }, loginEndpoint],
        }),
      ),
    )
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeEnabled())
    await userEvent.setup().click(screen.getByRole('combobox', { name: 'Login Endpoint' }))

    expect(await screen.findByRole('option', { name: /POST \/login/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /\/me\/login/ })).not.toBeInTheDocument()
  })

  it('says one setup serves every environment and everyone on the project', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject())

    expect(await screen.findByText(/One setup for every environment/)).toHaveTextContent(
      'One setup for every environment and everyone on the project. Put what differs (each environment\'s account, your own login) in {{variables}}.',
    )
  })

  it('shows the saved login endpoint as method + path', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id }))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('POST /login'))
  })

  it('clearing the login endpoint saves it as null', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const captured = captureLoginPut()
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id }))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('POST /login'))
    await user.click(screen.getByRole('button', { name: 'Clear login endpoint' }))

    expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Clear login endpoint' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save login automation' }))
    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({ login_endpoint_id: null })))
  })

  it('selecting an endpoint, filling in the fields, and saving fires a PUT with the expected body', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const captured = captureLoginPut(makeLogin({
      login_endpoint_id: loginEndpoint.id,
      token_path: 'data.token',
      username: 'alice',
      password: 'secret',
    }))

    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeEnabled())
    await user.type(screen.getByRole('combobox', { name: 'Login Endpoint' }), 'login')
    await user.click(await screen.findByRole('option', { name: /POST \/login/ }))
    expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('POST /login')

    await user.type(screen.getByLabelText('Token response path'), 'data.token')
    await user.type(screen.getByLabelText('Login username'), 'alice')
    await user.type(screen.getByLabelText('Login password'), 'secret')

    await user.click(screen.getByRole('button', { name: 'Save login automation' }))

    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({
      login_endpoint_id: loginEndpoint.id,
      token_path: 'data.token',
      username: 'alice',
      password: 'secret',
    })))
  })

  it('defaults the username/password JSON field names to "username"/"password" and saves overrides', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const captured = captureLoginPut(makeLogin({ username_field: 'email', password_field: 'pass' }))

    renderSection(mockProject())

    // Wait for every query the section depends on (auth config + the sibling queries
    // `useRefreshAuthToken` fires) to fully settle before editing — the config query's
    // loading-state default and its loaded default both render as "username", so a
    // premature edit can be silently reverted by the settle-triggered form-reset effect.
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getByLabelText('JSON field name the username is sent as')).toHaveValue('username'))
    expect(screen.getByLabelText('JSON field name the password is sent as')).toHaveValue('password')

    fireEvent.change(screen.getByLabelText('JSON field name the username is sent as'), { target: { value: 'email' } })
    fireEvent.change(screen.getByLabelText('JSON field name the password is sent as'), { target: { value: 'pass' } })

    const toastSuccess = vi.spyOn(toast, 'success')
    await user.click(screen.getByRole('button', { name: 'Save login automation' }))

    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({
      username_field: 'email',
      password_field: 'pass',
    })))
    // UX-settings-save-feedback: the Save confirms itself, naming the login.
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Login automation for "Default" saved'))
    expect(toastSuccess).toHaveBeenCalledTimes(1)
    toastSuccess.mockRestore()
  })

  // ── Token variable key (audit F-A5 / F-A2) ─────────────────────────────────

  it('defaults the Token Variable field to `token`, matching the bearer auth fallback', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByLabelText('Token variable key')).toHaveValue('token'))
  })

  it('re-saves a `{{token}}`-form Token Variable as the bare key name it has to be', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    // What the field's own autocomplete writes when a suggestion is picked — a template,
    // not a key name, so the upsert would create a variable literally named `{{apiToken}}`.
    const captured = captureLoginPut(makeLogin({ token_variable_key: 'apiToken' }))

    renderSection(mockProject())

    await waitFor(() => expect(screen.getByLabelText('Token variable key')).toHaveValue('token'))
    fireEvent.change(screen.getByLabelText('Token variable key'), { target: { value: '{{apiToken}}' } })
    await user.click(screen.getByRole('button', { name: 'Save login automation' }))

    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({
      token_variable_key: 'apiToken',
    })))
  })

  it('keeps the saved token variable when the field is cleared, so {{token}} references keep working', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const captured = captureLoginPut()
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByLabelText('Token variable key')).toHaveValue('token'))
    fireEvent.change(screen.getByLabelText('Token variable key'), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Save login automation' }))

    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({ token_variable_key: 'token' })))
  })

  it('shows the unwrapped key in the "reference it as" hint, not a double-wrapped one', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ token_variable_key: '{{apiToken}}' }))

    // Both the summary under the heading and the Token Variable hint name it.
    await waitFor(() => expect(screen.getAllByText('{{apiToken}}', { selector: 'code' })).toHaveLength(2))
    expect(screen.queryByText('{{{{apiToken}}}}', { selector: 'code' })).not.toBeInTheDocument()
  })

  // ── Disabled / boundary states ────────────────────────────────────────────

  it('disables the Refresh Token button until a login endpoint is saved', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeDisabled()
  })

  it('disables Save until the form is dirty relative to the saved login', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save login automation' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeDisabled()
  })

  it('enables the Refresh Token button once a login endpoint is configured', async () => {
    mockAuthConfig(makeConfig({ login_endpoint_id: loginEndpoint.id, token_path: 'data.token' }))
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id, token_path: 'data.token' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh Token' })).not.toBeDisabled())
  })

  // ── Says what it does (UX-token-automation-silent) ─────────────────────────

  it('says under its heading that it logs in by itself, naming the token variable', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ token_variable_key: 'accessToken' }))

    expect(await screen.findByText(/logs in for you and saves the token in/)).toHaveTextContent(
      'Once you pick a login endpoint, Postboy logs in for you and saves the token in {{accessToken}}: while it\'s empty, before you send a request or run a Workflow that uses it, and again when a sent request gets a 401 (a Workflow run offers Refresh token instead). Refresh Token logs in now.',
    )
    expect(screen.getByLabelText('Login username')).toHaveAttribute('placeholder', 'e.g. {{email}}')
  })

  it('confirms a successful Refresh Token with a toast naming the variable', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const absoluteLogin = { ...loginEndpoint, path: 'http://auth.example.test/login' }
    server.use(
      http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [absoluteLogin] })),
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string }
        return HttpResponse.json(
          { data: { id: 'ev-new', environment_id: 'env-1', key: body.key, value: body.value, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
      http.post('http://auth.example.test/login', () => HttpResponse.json({ data: { token: 'fresh' } })),
    )
    mockAuthConfig(makeConfig({ login_endpoint_id: absoluteLogin.id, token_path: 'data.token' }))
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const user = userEvent.setup()
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: absoluteLogin.id, token_path: 'data.token' }))

    const refresh = await screen.findByRole('button', { name: 'Refresh Token' })
    await waitFor(() => expect(refresh).not.toBeDisabled())
    await user.click(refresh)

    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Logged in. {{token}} for Env 1 has a new token.'))
    toastSuccessSpy.mockRestore()
  })

  it('explains itself in read-only mode once a login endpoint is set, without the Refresh Token it lacks', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), false, makeLogin({ login_endpoint_id: loginEndpoint.id }))
    const summary = await screen.findByText(/^Logs in for you and saves the token in/)
    expect(summary).not.toHaveTextContent('Refresh Token')
  })

  it('says "Logs in for you" once a login endpoint is picked', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id, token_path: 'data.token' }))
    expect(await screen.findByText(/^Logs in for you and saves the token in/)).toHaveTextContent('Refresh Token logs in now.')
  })

  // ── Role gating ────────────────────────────────────────────────────────────

  it('renders a read-only summary instead of editable controls when canEdit is false', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), false, makeLogin({ login_endpoint_id: loginEndpoint.id }))

    await waitFor(() => expect(screen.getByText('POST /login')).toBeInTheDocument())
    expect(screen.queryByRole('combobox', { name: 'Login Endpoint' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save login automation' })).not.toBeInTheDocument()
  })

  it('shows "No login endpoint configured" in read-only mode when none is set', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), false)

    await waitFor(() => expect(screen.getByText('No login endpoint configured')).toBeInTheDocument())
  })

  it('warns that sync deleted the login endpoint until another is picked (ADR 037 §5)', async () => {
    const detached = makeLogin({ login_endpoint_detached_from: 'POST /auth/login' })
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const { unmount } = renderSection(mockProject(), true, detached)

    expect(await screen.findByText(/was deleted by sync\. Pick another\./)).toHaveTextContent('Its login endpoint POST /auth/login was deleted by sync. Pick another.')
    unmount()

    renderSection(mockProject(), false, detached)
    expect(await screen.findByText(/was deleted by sync\./)).toHaveTextContent('Someone who can edit the project needs to pick another.')
    expect(screen.queryByText('No login endpoint configured')).not.toBeInTheDocument()
  })

  it('drops the warning once a login endpoint is configured', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), false, makeLogin({ login_endpoint_id: loginEndpoint.id, login_endpoint_detached_from: null }))

    await waitFor(() => expect(screen.getByText('POST /login')).toBeInTheDocument())
    expect(screen.queryByText(/deleted by sync/)).not.toBeInTheDocument()
  })

  // ── Logins nothing sends yet (before AUTH-AREAS-3) ─────────────────────────

  it("edits a login nothing sends yet without Refresh Token or the logs-in-for-you line", async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const seller = makeLogin({ name: 'Seller', token_variable_key: 'token_seller', login_endpoint_id: loginEndpoint.id })
    const captured = captureLoginPut(seller)
    renderSection(mockProject(), true, seller, false)

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('POST /login'))
    expect(screen.queryByRole('button', { name: 'Refresh Token' })).not.toBeInTheDocument()
    expect(screen.queryByText(/logs in for you/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Login username'), { target: { value: '{{seller_email}}' } })
    await user.click(screen.getByRole('button', { name: 'Save login automation' }))
    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({
      username: '{{seller_email}}',
      token_variable_key: 'token_seller',
    })))
  })
})
