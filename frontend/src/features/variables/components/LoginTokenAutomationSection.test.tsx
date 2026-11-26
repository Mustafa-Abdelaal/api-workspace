import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser, mockVariableOverrides, resetMockPersonalVariables } from '@/test/handlers'
import type { Endpoint } from '@/types/endpoint'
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
    is_official: false,
    owner_name: 'Test User',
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
    extra_fields: [],
    steps_using_count: 0,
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

/** The section starts closed; `openIt` (default) clicks it open, as a user does before editing. */
function renderSection(
  project: Project,
  canEdit = true,
  login: AuthLogin = makeLogin(),
  openIt = true,
) {
  const view = renderWithProviders(
    <LoginTokenAutomationSection project={project} login={login} canEdit={canEdit} />,
  )
  if (canEdit && openIt) fireEvent.click(screen.getByRole('button', { name: /Log in automatically/ }))
  return view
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
    resetMockPersonalVariables()
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('edits the setup with no environment active, and says Refresh Token needs one', async () => {
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id }))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toHaveValue('POST /login'))
    expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'About no environment' })).toHaveAccessibleDescription('Pick an environment in the top bar to log in now')
  })

  // ── Closed until opened (UX-settings-auth-words) ───────────────────────────

  it('starts closed, with only its name, an info icon and the login endpoint (or Off) showing', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const { unmount } = renderSection(mockProject(), true, makeLogin(), false)

    const toggle = screen.getByRole('button', { name: /Log in automatically/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Off')
    expect(screen.getByRole('button', { name: 'About log in automatically' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Login Endpoint' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save login automation' })).not.toBeInTheDocument()
    unmount()

    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id }), false)
    await waitFor(() => expect(screen.getByRole('button', { name: /Log in automatically/ })).toHaveTextContent('POST /login'))
  })

  it('opens on click and closes again, keeping what was typed and not saved', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin(), false)

    const toggle = screen.getByRole('button', { name: /Log in automatically/ })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.change(screen.getByLabelText('Login username'), { target: { value: '{{seller_email}}' } })

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('combobox', { name: 'Login username' })).not.toBeInTheDocument()

    await user.click(toggle)
    expect(screen.getByLabelText('Login username')).toHaveValue('{{seller_email}}')
  })

  it('keeps the field help in tooltips on the Username and Token variable labels, not as sentences', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ token_variable_key: 'seller_token' }))

    expect(screen.getByRole('button', { name: 'About username' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'About token variable' })).toBeInTheDocument()
    expect(screen.getByText(/Sent instead of the login endpoint's own body/)).toHaveClass('sr-only')
    expect(screen.getByText(/Variable this login saves its token in/)).toHaveClass('sr-only')
    expect(screen.queryByRole('button', { name: 'About password' })).not.toBeInTheDocument()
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

  it('says in its info tooltip that one setup serves every environment and everyone on the project', async () => {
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

  // ── Extra body fields ──────────────────────────────────────────────────────

  it('adds, saves and removes extra body fields as key-value rows, dropping an empty row', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const captured = captureLoginPut()

    renderSection(mockProject(), true, makeLogin({ extra_fields: [{ key: 'device_name', value: 'postboy' }] }))

    await waitFor(() => expect(screen.getByLabelText('Extra field 1 name')).toHaveValue('device_name'))
    expect(screen.getByLabelText('Extra field 1 value')).toHaveValue('postboy')

    await user.click(screen.getByRole('button', { name: 'Add field' }))
    await user.click(screen.getByRole('button', { name: 'Add field' }))
    fireEvent.change(screen.getByLabelText('Extra field 2 name'), { target: { value: 'client' } })
    // Row 3 stays empty, so it is not sent.
    await user.click(screen.getByRole('button', { name: 'Save login automation' }))

    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({
      extra_fields: [{ key: 'device_name', value: 'postboy' }, { key: 'client', value: '' }],
    })))

    await user.click(screen.getByRole('button', { name: 'Remove extra field 1' }))
    await user.click(screen.getByRole('button', { name: 'Save login automation' }))
    await waitFor(() => expect(captured.body).toEqual(expect.objectContaining({
      extra_fields: [{ key: 'client', value: '' }],
    })))
  })

  it('does not count an extra field row without a name as unsaved, so Refresh Token stays usable', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id, token_path: 'data.token' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Add field' }))
    expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeDisabled()

    // A value without a name is not sent either.
    fireEvent.change(screen.getByLabelText('Extra field 1 value'), { target: { value: 'postboy' } })
    expect(screen.getByRole('button', { name: 'Refresh Token' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeDisabled()
  })

  it('blocks Save and says why when an extra field repeats the username field or another extra field', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    captureLoginPut(makeLogin())

    renderSection(mockProject())

    await waitFor(() => expect(screen.getByRole('button', { name: 'Add field' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Add field' }))
    fireEvent.change(screen.getByLabelText('Extra field 1 name'), { target: { value: 'username' } })
    expect(screen.getByText(/"username" is already the username or password field name/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Extra field 1 name'), { target: { value: 'device_name' } })
    await user.click(screen.getByRole('button', { name: 'Add field' }))
    fireEvent.change(screen.getByLabelText('Extra field 2 name'), { target: { value: 'device_name' } })
    expect(screen.getByText(/"device_name" is listed twice/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Extra field 2 name'), { target: { value: 'client' } })
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeEnabled()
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
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id, token_path: 'data.token' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh Token' })).not.toBeDisabled())
  })

  // ── Says what it does (UX-token-automation-silent) ─────────────────────────

  it('says under its heading that it logs in by itself, naming the token variable', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ token_variable_key: 'accessToken' }))

    expect(await screen.findByText(/logs in for you when its area sends this login/)).toHaveTextContent(
      'Login Token Automation: Once you pick a login endpoint, Postboy logs in for you when its area sends this login: before a request or Workflow run that needs the token while it\'s empty, and again after a 401 (a Workflow run offers Refresh token instead). The token goes to your own {{accessToken}} for the active environment; only you use it. Refresh Token logs in now.',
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
      http.post('http://auth.example.test/login', () => HttpResponse.json({ data: { token: 'fresh' } })),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const user = userEvent.setup()
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: absoluteLogin.id, token_path: 'data.token' }))

    const refresh = await screen.findByRole('button', { name: 'Refresh Token' })
    await waitFor(() => expect(refresh).not.toBeDisabled())
    await user.click(refresh)

    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Logged in. Your own {{token}} for Env 1 has a new token (only you use it).'))
    expect(mockVariableOverrides.find((o) => o.key === 'token')).toMatchObject({ value: 'fresh', environment_id: 'env-1' })
    toastSuccessSpy.mockRestore()
  })

  it('explains itself in read-only mode once a login endpoint is set, without the Refresh Token it lacks', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), false, makeLogin({ login_endpoint_id: loginEndpoint.id }))
    const summary = await screen.findByText(/^Logs in for you when its area sends this login/)
    expect(summary).not.toHaveTextContent('Refresh Token')
  })

  it('says "Logs in for you" once a login endpoint is picked', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_id: loginEndpoint.id, token_path: 'data.token' }))
    expect(await screen.findByText(/^Logs in for you when its area sends this login/)).toHaveTextContent('Refresh Token logs in now.')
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
    const { unmount } = renderSection(mockProject(), true, detached, false)

    // The section was never clicked open: it opens by itself, so the warning can't be missed.
    expect(screen.getByRole('button', { name: /Log in automatically/ })).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByText(/was deleted by sync\. Pick another\./)).toHaveTextContent('Its login endpoint POST /auth/login was deleted by sync. Pick another.')
    unmount()

    renderSection(mockProject(), false, detached)
    expect(await screen.findByText(/was deleted by sync\./)).toHaveTextContent('Someone who can edit the project needs to pick another.')
    expect(screen.queryByText('No login endpoint configured')).not.toBeInTheDocument()
  })

  it('stays open while another login endpoint is picked after sync deleted the old one', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), true, makeLogin({ login_endpoint_detached_from: 'POST /auth/login' }), false)

    const toggle = screen.getByRole('button', { name: /Log in automatically/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeEnabled())
    await user.type(screen.getByRole('combobox', { name: 'Login Endpoint' }), 'login')
    await user.click(await screen.findByRole('option', { name: /POST \/login/ }))

    expect(screen.queryByText(/was deleted by sync/)).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeEnabled()
  })

  it('drops the warning once a login endpoint is configured', async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    renderSection(mockProject(), false, makeLogin({ login_endpoint_id: loginEndpoint.id, login_endpoint_detached_from: null }))

    await waitFor(() => expect(screen.getByText('POST /login')).toBeInTheDocument())
    expect(screen.queryByText(/deleted by sync/)).not.toBeInTheDocument()
  })

  // ── Any login, not just the Default one (AUTH-AREAS-3) ─────────────────────

  it("logs a second login in with its own fields and saves the token in your own override of its own variable", async () => {
    const user = userEvent.setup()
    let loginBody: unknown = null
    const absoluteLogin = { ...loginEndpoint, path: 'http://auth.example.test/login' }
    server.use(
      http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [absoluteLogin] })),
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      http.post('http://auth.example.test/login', async ({ request }) => {
        loginBody = await request.json()
        return HttpResponse.json({ data: { token: 'seller-token' } })
      }),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const seller = makeLogin({
      name: 'Seller', token_variable_key: 'token_seller', login_endpoint_id: absoluteLogin.id, token_path: 'data.token',
      username: 'seller@example.com', password: 'pw',
    })
    renderSection(mockProject(), true, seller)

    const refresh = await screen.findByRole('button', { name: 'Refresh Token' })
    await waitFor(() => expect(refresh).not.toBeDisabled())
    await user.click(refresh)

    await waitFor(() => expect(mockVariableOverrides.find((o) => o.key === 'token_seller')).toMatchObject({ value: 'seller-token', environment_id: 'env-1' }))
    expect(loginBody).toEqual({ username: 'seller@example.com', password: 'pw' })
    expect(mockVariableOverrides.find((o) => o.key === 'token')).toBeUndefined()
  })
})
