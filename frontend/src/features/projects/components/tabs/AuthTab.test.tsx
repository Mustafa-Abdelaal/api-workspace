import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser } from '@/test/handlers'
import { AuthTab } from './AuthTab'
import type { AuthArea, AuthLogin } from '@/types/authArea'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'
const PROJECT_ID = '01JRTEST00000000PROJECT01'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: PROJECT_ID,
    name: 'RX',
    description: null,
    base_url: null,
    default_auth_type: 'oauth2',
    default_auth_config: { type: 'oauth2', token_url: 'https://auth.test/token', client_id: 'app' },
    my_role: 'owner',
    my_can_edit: true,
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

function makeLogin(overrides: Partial<AuthLogin> = {}): AuthLogin {
  return {
    id: 'login-default',
    auth_area_id: 'area-default',
    name: 'Default',
    position: 0,
    auth_type: 'oauth2',
    auth_config: { type: 'oauth2', token_url: 'https://auth.test/token', client_id: 'app' },
    login_endpoint_id: null,
    login_endpoint_detached_from: null,
    token_path: null,
    username: null,
    password: null,
    username_field: 'username',
    password_field: 'password',
    extra_fields: [],
    token_variable_key: 'token',
    steps_using_count: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function makeArea(overrides: Partial<AuthArea> = {}): AuthArea {
  const logins = overrides.logins ?? [makeLogin()]
  return {
    id: 'area-default',
    project_id: PROJECT_ID,
    name: 'Everything else',
    position: 0,
    is_default: true,
    folder_ids: [],
    endpoint_ids: [],
    active_login_id: logins[0]?.id ?? null,
    created_at: '',
    updated_at: '',
    ...overrides,
    logins,
  }
}

const folder: Folder = {
  id: 'folder-landlord', project_id: PROJECT_ID, parent_id: null, name: 'Landlord', order: 0, created_at: '', updated_at: '',
}

const endpoint: Endpoint = {
  id: 'endpoint-billing',
  project_id: PROJECT_ID,
  folder_id: null,
  order: 0,
  resource_id: null,
  request_schema_id: null,
  response_shape: 'single',
  response_wrapped: true,
  method: 'GET',
  path: '/billing',
  name: 'Billing',
  description: null,
  auth_type: 'inherit',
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

const landlordArea = makeArea({
  id: 'area-landlord',
  name: 'Landlord API',
  position: 1,
  is_default: false,
  folder_ids: [folder.id],
  endpoint_ids: [endpoint.id],
  logins: [makeLogin({ id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', auth_type: 'bearer', auth_config: { type: 'bearer', token: '{{token_landlord}}' }, token_variable_key: 'token_landlord' })],
})

function mockAreas(areas: AuthArea[]) {
  server.use(http.get(`${API}/projects/${PROJECT_ID}/auth-areas`, () => HttpResponse.json({ data: areas })))
}

function mockTree(folders: Folder[] = [], endpoints: Endpoint[] = []) {
  server.use(
    http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: folders })),
    http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ data: endpoints })),
  )
}

describe('AuthTab — areas and logins (ADR 039)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
    mockTree()
    mockAreas([makeArea()])
  })

  afterEach(() => vi.restoreAllMocks())

  it('shows a loading state, then the default area with its Default login', async () => {
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(screen.getByLabelText('Loading auth areas')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'All endpoints' })).toBeInTheDocument()
    expect(screen.getByText('Every endpoint no other area covers.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Default.*OAuth 2\.0/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps the explanation of areas and logins in an info tooltip, not as paragraphs on the tab', async () => {
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByRole('button', { name: 'About areas and logins' })).toBeInTheDocument()
    const tip = screen.getByText(/^Every endpoint set to/).parentElement as HTMLElement
    expect(tip).toHaveClass('sr-only')
    expect(tip).toHaveTextContent('An area is a set of folders and endpoints that log in the same way')
    expect(tip).toHaveTextContent(
      'Every endpoint set to “Inherit from Project” sends its area\'s login, and logs in with it when that login has Log in automatically. Each area sends your active login: its first one until you pick another (marked In use when the area has several). Pick another from the login switcher in the top bar, beside the environment (Alt+Shift+L cycles them); it logs in first when needed. Tokens are saved in your own variables, so your logins never change what teammates send.',
    )
  })

  it("starts each login's automation closed inside the open login, and opens it on click", async () => {
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    const toggle = await screen.findByRole('button', { name: /Log in automatically/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('combobox', { name: 'Login Endpoint' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save login automation' })).not.toBeInTheDocument()

    await user.click(toggle)
    expect(screen.getByRole('combobox', { name: 'Login Endpoint' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeInTheDocument()
  })

  it('opens a login\'s automation by itself when sync deleted its login endpoint', async () => {
    mockAreas([makeArea({ logins: [makeLogin({ login_endpoint_detached_from: 'POST /auth/login' })] })])
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByText(/was deleted by sync\. Pick another\./)).toBeVisible()
    expect(screen.getByRole('button', { name: /Log in automatically/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('offers Reassign endpoint auth… as a button with an info icon beside it holding the explanation', async () => {
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByRole('button', { name: 'Reassign endpoint auth…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'About reassign endpoint auth' })).toHaveAccessibleDescription(expect.stringContaining('Inherit from Project'))
    expect(screen.queryByText('Existing Endpoints')).not.toBeInTheDocument()
    expect(screen.queryByText(/Select endpoints to switch their own auth/)).not.toBeInTheDocument()
  })

  it('shows an error with a retry when the areas fail to load', async () => {
    server.use(http.get(`${API}/projects/${PROJECT_ID}/auth-areas`, () => HttpResponse.json({ message: 'Boom' }, { status: 500 })))
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn\'t load this project\'s auth areas.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('shows the OAuth 2.0 editor of the only login to a member who can edit', async () => {
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByRole('combobox', { name: 'OAuth2 token URL' })).toHaveValue('https://auth.test/token')
    expect(screen.getByRole('button', { name: 'Get new token' })).toBeInTheDocument()
  })

  it('shows a read-only member the areas, the type and the token controls, but nothing to edit', async () => {
    mockAreas([makeArea(), landlordArea])
    mockTree([folder], [endpoint])
    renderWithProviders(<AuthTab project={makeProject({ my_role: 'qa', my_can_edit: false })} />)

    expect(await screen.findByRole('heading', { name: 'Landlord API' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View only' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: /Default.*OAuth 2\.0/ }))
    expect(screen.getByText('OAuth 2.0')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Get new token' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'OAuth2 token URL' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add area' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add login' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Rename/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Choose folders and endpoints…' })).not.toBeInTheDocument()
  })

  it('lists what an area covers and marks the login each area sends for you as In use', async () => {
    const admin = makeLogin({ id: 'login-admin', auth_area_id: 'area-landlord', name: 'Admin', position: 1, auth_type: 'bearer', token_variable_key: 'token_admin' })
    mockAreas([makeArea(), makeArea({ ...landlordArea, logins: [...landlordArea.logins, admin] })])
    mockTree([folder], [endpoint])
    renderWithProviders(<AuthTab project={makeProject()} />)

    const covers = await screen.findByRole('list', { name: 'What Landlord API covers' })
    await waitFor(() => expect(within(covers).getByText('Landlord')).toBeInTheDocument())
    expect(within(covers).getByText('/billing')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Landlord.*Bearer Token/ })).toHaveTextContent('In use')
    expect(screen.getByRole('button', { name: /^Admin.*Bearer Token/ })).not.toHaveTextContent('In use')
    // An area with one login has nothing to tell apart.
    expect(screen.getByRole('button', { name: /Default.*OAuth 2\.0/ })).not.toHaveTextContent('In use')
    expect(screen.queryByText('Not in use yet')).not.toBeInTheDocument()
  })

  it("offers Get new token on every OAuth 2.0 login, each storing its token in its own variable", async () => {
    const oauthLanding = makeArea({
      ...landlordArea,
      logins: [makeLogin({ id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', token_variable_key: 'token_landlord' })],
    })
    mockAreas([makeArea(), oauthLanding])
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: /Landlord.*OAuth 2\.0/ }))
    await user.click(screen.getByRole('button', { name: /Default.*OAuth 2\.0/ }))

    expect(screen.getAllByRole('combobox', { name: 'OAuth2 token URL' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Get new token' })).toHaveLength(2)
    // The Default login keeps where its token always was; another login gets its own.
    expect(screen.getAllByRole('textbox', { name: 'OAuth2 token variable name' }).map((input) => (input as HTMLInputElement).value)).toEqual([
      'oauth2_access_token',
      'token_landlord',
    ])
  })

  it('saves a login\'s auth with a PUT to that login and confirms it with a toast', async () => {
    let body: unknown = null
    server.use(
      http.put(`${API}/auth-logins/login-default`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: makeLogin() })
      }),
    )
    const toastSuccess = vi.spyOn(toast, 'success')
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.type(await screen.findByRole('combobox', { name: 'OAuth2 token URL' }), '/v2')
    await user.click(screen.getByRole('button', { name: 'Save auth' }))

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Auth for "Default" saved'))
    expect(body).toEqual(expect.objectContaining({
      auth_type: 'oauth2',
      auth_config: expect.objectContaining({ token_url: 'https://auth.test/token/v2' }),
    }))
  })

  it('adds an area by name', async () => {
    let body: unknown = null
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/auth-areas`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: makeArea({ id: 'area-new', name: 'Tenant API', is_default: false, logins: [] }) }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Add area' }))
    await user.type(screen.getByRole('textbox', { name: 'Area name, e.g. Landlord API' }), 'Tenant API{Enter}')

    await waitFor(() => expect(body).toEqual({ name: 'Tenant API' }))
  })

  it('adds a login to an area', async () => {
    let body: unknown = null
    server.use(
      http.post(`${API}/auth-areas/area-default/auth-logins`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: makeLogin({ id: 'login-seller', name: 'Seller' }) }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Add login' }))
    await user.type(screen.getByRole('textbox', { name: 'Login name, e.g. Seller' }), 'Seller')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    // It starts like the area's first login (here OAuth 2.0, no automation), credentials left out.
    await waitFor(() => expect(body).toEqual({
      name: 'Seller', auth_type: 'oauth2', login_endpoint_id: null, token_path: null, username_field: 'username', password_field: 'password', extra_fields: [],
    }))
  })

  it('never offers to delete the last login of the default area, or the default area itself', async () => {
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByRole('button', { name: 'Rename login Default' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete login Default' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete area All endpoints' })).not.toBeInTheDocument()
  })

  it('names how many Workflow steps run as a deleted login and that they go back to the active login', async () => {
    const admin = makeLogin({ id: 'login-admin', auth_area_id: 'area-landlord', name: 'Admin', position: 1, auth_type: 'bearer', token_variable_key: 'token_admin', steps_using_count: 3 })
    mockAreas([makeArea(), makeArea({ ...landlordArea, logins: [...landlordArea.logins, admin] })])
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Delete login Admin' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete login "Admin"?' })
    expect(dialog).toHaveTextContent('3 Workflow steps set to Run as "Admin" go back to the active login.')
  })

  it('says one step in the singular, and that no step runs as a login nothing uses', async () => {
    const used = makeLogin({ id: 'login-used', auth_area_id: 'area-landlord', name: 'Used', position: 1, auth_type: 'bearer', token_variable_key: 'token_used', steps_using_count: 1 })
    const idle = makeLogin({ id: 'login-idle', auth_area_id: 'area-landlord', name: 'Idle', position: 2, auth_type: 'bearer', token_variable_key: 'token_idle', steps_using_count: 0 })
    mockAreas([makeArea(), makeArea({ ...landlordArea, logins: [...landlordArea.logins, used, idle] })])
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Delete login Used' }))
    expect(await screen.findByRole('dialog', { name: 'Delete login "Used"?' })).toHaveTextContent('1 Workflow step set to Run as "Used" goes back to the active login.')
    await user.keyboard('{Escape}')
    await user.click(await screen.findByRole('button', { name: 'Delete login Idle' }))
    expect(await screen.findByRole('dialog', { name: 'Delete login "Idle"?' })).toHaveTextContent('No Workflow step is set to Run as "Idle".')
  })

  it('fetches the areas again when the delete dialog opens, so the step count is not a stale one', async () => {
    const stale = makeLogin({ id: 'login-seller', auth_area_id: 'area-landlord', name: 'Seller', position: 1, auth_type: 'bearer', token_variable_key: 'token_seller', steps_using_count: 0 })
    const fresh = { ...stale, steps_using_count: 2 }
    let calls = 0
    server.use(http.get(`${API}/projects/${PROJECT_ID}/auth-areas`, () => {
      calls += 1
      const seller = calls === 1 ? stale : fresh
      return HttpResponse.json({ data: [makeArea(), makeArea({ ...landlordArea, logins: [...landlordArea.logins, seller] })] })
    }))
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Delete login Seller' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete login "Seller"?' })
    await waitFor(() => expect(dialog).toHaveTextContent('2 Workflow steps set to Run as "Seller" go back to the active login.'))
    expect(dialog).not.toHaveTextContent('No Workflow step')
  })

  it('deletes an area after confirming', async () => {
    mockAreas([makeArea(), landlordArea])
    let deleted = false
    server.use(
      http.delete(`${API}/auth-areas/area-landlord`, () => {
        deleted = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Delete area Landlord API' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete area "Landlord API"?' })
    expect(dialog).toHaveTextContent('Its folders and endpoints go back to "All endpoints", or to the area of a folder above them.')
    expect(dialog).toHaveTextContent('Workflow steps set to Run as one of its logins go back to the active login.')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(deleted).toBe(true))
  })

  it('picks an area\'s folders and endpoints, saving a fully picked folder as the folder', async () => {
    const tenant = makeArea({ id: 'area-tenant', name: 'Tenant API', is_default: false, logins: [] })
    const orders = { ...endpoint, id: 'endpoint-orders', path: '/orders', folder_id: folder.id }
    mockAreas([makeArea(), tenant])
    mockTree([folder], [orders, endpoint])
    let body: unknown = null
    server.use(
      http.put(`${API}/auth-areas/area-tenant`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: tenant })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByText('No folders or endpoints yet, so this area covers nothing.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Choose folders and endpoints…' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Select all endpoints' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(body).toEqual({ folder_ids: [folder.id], endpoint_ids: [endpoint.id] }))
  })

  it('names the area that covers a folder or endpoint beside it in the picker, so ticking it can\'t move it unseen', async () => {
    const tenant = makeArea({ id: 'area-tenant', name: 'Tenant API', is_default: false, logins: [] })
    const orders = { ...endpoint, id: 'endpoint-orders', path: '/orders', folder_id: folder.id }
    mockAreas([makeArea(), tenant, landlordArea])
    mockTree([folder], [orders, endpoint])
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    const card = await screen.findByRole('region', { name: 'Tenant API' })
    await user.click(await within(card).findByRole('button', { name: 'Choose folders and endpoints…' }))
    const dialog = await screen.findByRole('dialog')

    // The folder and the root endpoint are Landlord API's; /orders inherits its folder's label.
    expect(within(dialog).getAllByText('Landlord API')).toHaveLength(2)
  })

  it('names the reason when saving a login\'s auth fails', async () => {
    server.use(
      http.put(`${API}/auth-logins/login-default`, () =>
        HttpResponse.json({ message: 'Invalid.', errors: { auth_type: ['The auth type is invalid.'] } }, { status: 422 })),
    )
    const toastError = vi.spyOn(toast, 'error')
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.type(await screen.findByRole('combobox', { name: 'OAuth2 token URL' }), '/v2')
    await user.click(screen.getByRole('button', { name: 'Save auth' }))

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Auth for "Default" not saved: The auth type is invalid.'))
  })

  it('names the reason when deleting an area fails', async () => {
    mockAreas([makeArea(), landlordArea])
    server.use(
      http.delete(`${API}/auth-areas/area-landlord`, () =>
        HttpResponse.json({ message: 'No.', errors: { area: ['It can\'t be deleted.'] } }, { status: 422 })),
    )
    const toastError = vi.spyOn(toast, 'error')
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Delete area Landlord API' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete area "Landlord API"?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Area "Landlord API" not deleted: It can\'t be deleted.'))
  })

  it('says when an area has no logins yet', async () => {
    mockAreas([makeArea(), makeArea({ id: 'area-empty', name: 'Tenant API', is_default: false, logins: [] })])
    renderWithProviders(<AuthTab project={makeProject()} />)

    const card = await screen.findByRole('region', { name: 'Tenant API' })
    expect(within(card).getByText(/^No logins yet\. Until it has one, its endpoints send your login in All endpoints\.$/)).toBeInTheDocument()
  })

  it('shows a new area once it is created', async () => {
    let areas = [makeArea()]
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/auth-areas`, () => HttpResponse.json({ data: areas })),
      http.post(`${API}/projects/${PROJECT_ID}/auth-areas`, () => {
        const created = makeArea({ id: 'area-new', name: 'Tenant API', is_default: false, logins: [] })
        areas = [...areas, created]
        return HttpResponse.json({ data: created }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Add area' }))
    await user.type(screen.getByRole('textbox', { name: 'Area name, e.g. Landlord API' }), 'Tenant API{Enter}')

    expect(await screen.findByRole('heading', { name: 'Tenant API' })).toBeInTheDocument()
  })

  it('returns focus to Add area when its name form is closed with Escape', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Add area' }))
    await user.keyboard('{Escape}')

    expect(screen.getByRole('button', { name: 'Add area' })).toHaveFocus()
  })

  function recordAreaRenames() {
    const bodies: unknown[] = []
    server.use(
      http.put(`${API}/auth-areas/area-default`, async ({ request }) => {
        const body = (await request.json()) as Partial<AuthArea>
        bodies.push(body)
        return HttpResponse.json({ data: makeArea(body) })
      }),
    )
    return bodies
  }

  it("opens the stock default area's rename box with the name it shows", async () => {
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Rename area All endpoints' }))
    expect(screen.getByRole('textbox', { name: 'Area name' })).toHaveValue('All endpoints')
  })

  it('saves nothing when the shown name is submitted unchanged', async () => {
    const bodies = recordAreaRenames()
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Rename area All endpoints' }))
    await user.keyboard('{Enter}')

    expect(screen.queryByRole('textbox', { name: 'Area name' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'All endpoints' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename area All endpoints' })).toHaveFocus()
    expect(bodies).toEqual([])
  })

  it('saves a newly typed area name', async () => {
    const bodies = recordAreaRenames()
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Rename area All endpoints' }))
    const input = screen.getByRole('textbox', { name: 'Area name' })
    await user.clear(input)
    await user.type(input, 'Main API{Enter}')

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Area name' })).not.toBeInTheDocument())
    expect(bodies).toEqual([{ name: 'Main API' }])
  })

  it('keeps a default area its owner renamed under that name', async () => {
    mockAreas([makeArea({ name: 'Main API' })])
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(await screen.findByRole('heading', { name: 'Main API' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'All endpoints' })).not.toBeInTheDocument()
  })

  it('returns focus to the rename button when renaming a login is cancelled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: 'Rename login Default' }))
    expect(screen.getByRole('textbox', { name: 'Login name' })).toHaveFocus()
    await user.keyboard('{Escape}')

    expect(screen.getByRole('button', { name: 'Rename login Default' })).toHaveFocus()
  })

  it('keeps unsaved login automation edits when the login\'s auth is saved', async () => {
    server.use(
      http.put(`${API}/auth-logins/login-default`, async ({ request }) => {
        const body = (await request.json()) as Partial<AuthLogin>
        const saved = makeLogin({ auth_config: body.auth_config ?? null, updated_at: 'later' })
        mockAreas([makeArea({ logins: [saved] })])
        return HttpResponse.json({ data: saved })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    await user.click(await screen.findByRole('button', { name: /Log in automatically/ }))
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Login username' })).toBeInTheDocument())
    fireEvent.change(screen.getByRole('combobox', { name: 'Login username' }), { target: { value: '{{seller_email}}' } })
    await user.type(screen.getByRole('combobox', { name: 'OAuth2 token URL' }), '/v2')
    await user.click(screen.getByRole('button', { name: 'Save auth' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save auth' })).toBeDisabled())
    expect(screen.getByRole('combobox', { name: 'Login username' })).toHaveValue('{{seller_email}}')
    expect(screen.getByRole('button', { name: 'Save login automation' })).toBeEnabled()
  })

  it('starts a new login like the area\'s first one, with its Bearer token on its own variable', async () => {
    const bearerArea = makeArea({
      ...landlordArea,
      logins: [makeLogin({
        id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', auth_type: 'bearer',
        auth_config: { type: 'bearer', token: '{{token_landlord}}' }, token_variable_key: 'token_landlord',
        login_endpoint_id: endpoint.id, token_path: 'data.token', username: 'boss', password: 'pw', username_field: 'email',
        extra_fields: [{ key: 'device_name', value: 'postboy' }],
      })],
    })
    mockAreas([makeArea(), bearerArea])
    mockTree([folder], [endpoint])
    let created: unknown = null
    let updated: unknown = null
    server.use(
      http.post(`${API}/auth-areas/area-landlord/auth-logins`, async ({ request }) => {
        created = await request.json()
        return HttpResponse.json({ data: makeLogin({ id: 'login-tenant-admin', auth_area_id: 'area-landlord', name: 'Second', auth_type: 'bearer', auth_config: null, token_variable_key: 'token_second' }) }, { status: 201 })
      }),
      http.put(`${API}/auth-logins/login-tenant-admin`, async ({ request }) => {
        updated = await request.json()
        return HttpResponse.json({ data: makeLogin({ id: 'login-tenant-admin' }) })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<AuthTab project={makeProject()} />)

    const card = await screen.findByRole('region', { name: 'Landlord API' })
    await user.click(within(card).getByRole('button', { name: 'Add login' }))
    await user.type(within(card).getByRole('textbox', { name: 'Login name, e.g. Seller' }), 'Second{Enter}')

    await waitFor(() => expect(updated).toEqual({ auth_config: { type: 'bearer', token: '{{token_second}}' } }))
    expect(created).toEqual({
      name: 'Second',
      auth_type: 'bearer',
      login_endpoint_id: endpoint.id,
      token_path: 'data.token',
      username_field: 'email',
      password_field: 'password',
      extra_fields: [{ key: 'device_name', value: 'postboy' }],
    })
  })

  it('holds what an area covers until the folders and endpoints have loaded', async () => {
    mockAreas([makeArea(), landlordArea])
    server.use(http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => new Promise(() => {})))
    renderWithProviders(<AuthTab project={makeProject()} />)

    const card = await screen.findByRole('region', { name: 'Landlord API' })
    expect(within(card).getByText('Loading folders and endpoints…')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Choose folders and endpoints…' })).toBeDisabled()
  })
  it('offers a retry when the folders and endpoints fail to load', async () => {
    mockAreas([makeArea(), landlordArea])
    server.use(http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ message: 'Boom' }, { status: 500 })))
    renderWithProviders(<AuthTab project={makeProject()} />)

    const card = await screen.findByRole('region', { name: 'Landlord API' })
    expect(await within(card).findByRole('alert')).toHaveTextContent('Couldn\'t load folders and endpoints.')
    expect(within(card).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Choose folders and endpoints…' })).toBeDisabled()
  })
})
