import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { loginFailureKey, resetLoginSwitchStore, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import {
  authAreasHandler,
  makeAuthArea,
  makeAuthLogin,
  mockUser,
  mockVariableOverrides,
  setMockVariableOverrides,
} from '@/test/handlers'
import type { AuthArea } from '@/types/authArea'
import { LoginSwitcher } from './LoginSwitcher'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const API = 'http://localhost:8000/api'
const LOGIN_URL = 'https://api.example.com/login'

const loginEndpoint = {
  id: 'endpoint-login', project_id: 'proj-1', folder_id: null, order: 0, resource_id: null,
  request_schema_id: null, method: 'POST', path: LOGIN_URL, name: 'Login', description: null,
  auth_type: 'none', auth_config: null, query_params: null, headers: null, body: null,
  body_mode: null, path_params: null, created_at: '', updated_at: '',
}

const seller = makeAuthLogin('proj-1', {
  id: 'login-seller', name: 'Seller', auth_type: 'bearer', auth_config: null,
  login_endpoint_id: 'endpoint-login', token_path: 'token', username: 'seller@example.com', password: 'spw',
  token_variable_key: 'token_seller',
})
const buyer = makeAuthLogin('proj-1', {
  id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer', auth_config: null,
  login_endpoint_id: 'endpoint-login', token_path: 'token', username: 'buyer@example.com', password: 'bpw',
  token_variable_key: 'token_buyer',
})
const fixed = makeAuthLogin('proj-1', {
  id: 'login-fixed', name: 'Service', position: 2, auth_type: 'bearer', auth_config: { type: 'bearer', token: 'abc' },
  token_variable_key: 'token_service',
})

/** The default area with Seller, Buyer and a fixed-token login; `active` is the viewer's pick. */
function tenantArea(active: string = seller.id): AuthArea {
  return makeAuthArea('proj-1', { logins: [seller, buyer, fixed], active_login_id: active })
}

/** Serves the areas and answers **activate** by moving the area's `active_login_id`, like the API. */
function mockAreas(initial: AuthArea[]) {
  let areas = initial
  const activated: string[] = []
  server.use(
    http.get(`${API}/projects/proj-1/auth-areas`, () => HttpResponse.json({ data: areas })),
    http.post(`${API}/auth-logins/:id/activate`, ({ params }) => {
      const id = String(params.id)
      activated.push(id)
      areas = areas.map((area) => (area.logins.some((l) => l.id === id) ? { ...area, active_login_id: id } : area))
      return HttpResponse.json({ data: areas.find((area) => area.active_login_id === id) })
    }),
  )
  return activated
}

function mockEnvironment() {
  server.use(
    http.get(`${API}/projects/proj-1/environments`, () =>
      HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Staging', is_active: true, is_local: false, expires_at: null, created_at: '', updated_at: '' }] }),
    ),
    http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
    http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [loginEndpoint] })),
    http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
  )
  useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
}

async function openMenu(name: RegExp = /^Active login: /) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name }))
  await screen.findByRole('menu')
  return user
}

describe('LoginSwitcher', () => {
  beforeEach(() => {
    resetUIStore()
    resetLoginSwitchStore()
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    mockEnvironment()
  })

  it('stays hidden while the project has one login, so it looks as it always did', async () => {
    server.use(authAreasHandler('proj-1', [makeAuthArea('proj-1')]))
    renderWithProviders(<LoginSwitcher />)
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Active login: / })).not.toBeInTheDocument())
  })

  it('shows the active login with its status, and lists every login with theirs', async () => {
    mockAreas([tenantArea()])
    setMockVariableOverrides('proj-1', [{ key: 'token_seller', value: 'seller-token', environment_id: 'env-1' }])
    renderWithProviders(<LoginSwitcher />)

    expect(await screen.findByRole('button', { name: 'Active login: Seller (All endpoints), logged in' })).toBeInTheDocument()
    await openMenu()
    expect(screen.getByRole('menuitemradio', { name: /Seller.*Logged in/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: /Buyer.*Not logged in/ })).toHaveAttribute('aria-checked', 'false')
    // A fixed token has nothing to log in.
    expect(screen.getByRole('menuitemradio', { name: 'Service' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Log in again as Seller' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Manage logins…' })).toBeInTheDocument()
  })

  it('has no area heading while only one area has logins, and shows a status dot on each row', async () => {
    mockAreas([tenantArea()])
    setMockVariableOverrides('proj-1', [{ key: 'token_seller', value: 'seller-token', environment_id: 'env-1' }])
    renderWithProviders(<LoginSwitcher />)

    await openMenu()
    expect(screen.queryByText('All endpoints')).not.toBeInTheDocument()
    expect(screen.queryByText('Everything else')).not.toBeInTheDocument()
    const sellerRow = screen.getByRole('menuitemradio', { name: /Seller/ })
    expect(sellerRow.querySelector('.rounded-full')).not.toBeNull()
    expect(within(sellerRow).getByText('Logged in')).toHaveClass('sr-only')
  })

  it('heads each area when several have logins, naming the stock default area All endpoints', async () => {
    mockAreas([
      tenantArea(),
      makeAuthArea('proj-1', {
        id: 'area-landlord', name: 'Landlord API', is_default: false,
        logins: [makeAuthLogin('proj-1', { id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', token_variable_key: 'token_landlord' })],
      }),
    ])
    renderWithProviders(<LoginSwitcher />)

    await openMenu()
    expect(screen.getByRole('group', { name: 'All endpoints' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Landlord API' })).toBeInTheDocument()
  })

  it('shows a default area name its owner chose as stored', async () => {
    mockAreas([
      makeAuthArea('proj-1', { name: 'Public API', logins: [seller, buyer], active_login_id: seller.id }),
      makeAuthArea('proj-1', {
        id: 'area-landlord', name: 'Landlord API', is_default: false,
        logins: [makeAuthLogin('proj-1', { id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', token_variable_key: 'token_landlord' })],
      }),
    ])
    renderWithProviders(<LoginSwitcher />)

    await openMenu()
    expect(screen.getByRole('group', { name: 'Public API' })).toBeInTheDocument()
    expect(screen.queryByText('All endpoints')).not.toBeInTheDocument()
  })

  it('logs in a login whose token is empty, then makes it active, into your own override', async () => {
    const activated = mockAreas([tenantArea()])
    let loginBody: unknown = null
    server.use(http.post(LOGIN_URL, async ({ request }) => {
      loginBody = await request.json()
      return HttpResponse.json({ token: 'buyer-token' })
    }))
    renderWithProviders(<LoginSwitcher />)

    const user = await openMenu()
    await user.click(screen.getByRole('menuitemradio', { name: /Buyer/ }))

    await waitFor(() => expect(activated).toEqual(['login-buyer']))
    expect(loginBody).toEqual({ username: 'buyer@example.com', password: 'bpw' })
    expect(mockVariableOverrides.find((o) => o.key === 'token_buyer')).toMatchObject({ value: 'buyer-token', environment_id: 'env-1' })
    expect(await screen.findByRole('button', { name: 'Active login: Buyer (All endpoints), logged in' })).toBeInTheDocument()
    expect(toast.success).toHaveBeenCalledWith('Logged in as Buyer')
  })

  it("switches at once to a login whose token is already there, or that has nothing to log in", async () => {
    const activated = mockAreas([tenantArea()])
    let loginCalls = 0
    server.use(http.post(LOGIN_URL, () => { loginCalls++; return HttpResponse.json({ token: 'x' }) }))
    setMockVariableOverrides('proj-1', [{ key: 'token_buyer', value: 'kept', environment_id: 'env-1' }])
    renderWithProviders(<LoginSwitcher />)

    let user = await openMenu()
    await user.click(screen.getByRole('menuitemradio', { name: /Buyer/ }))
    await screen.findByRole('button', { name: /^Active login: Buyer/ })
    user = await openMenu()
    await user.click(screen.getByRole('menuitemradio', { name: 'Service' }))

    await waitFor(() => expect(activated).toEqual(['login-buyer', 'login-fixed']))
    expect(loginCalls).toBe(0)
  })

  it('stays on the previous login when the login fails, and says why', async () => {
    const activated = mockAreas([tenantArea()])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ message: 'Invalid credentials' }, { status: 401 })))
    renderWithProviders(<LoginSwitcher />)

    const user = await openMenu()
    await user.click(screen.getByRole('menuitemradio', { name: /Buyer/ }))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Couldn\'t log in as Buyer: Login request failed (401): Invalid credentials', {
        description: 'Still using Seller.',
      }),
    )
    expect(activated).toEqual([])
    expect(screen.getByRole('button', { name: /^Active login: Seller/ })).toBeInTheDocument()
    await openMenu()
    expect(screen.getByRole('menuitemradio', { name: /Buyer.*Failed/ })).toHaveAttribute('aria-checked', 'false')
  })

  it('shows Logging in… and disables the logins while a login is out', async () => {
    mockAreas([tenantArea()])
    let respond: () => void = () => {}
    const answered = new Promise<void>((resolve) => { respond = resolve })
    server.use(http.post(LOGIN_URL, async () => { await answered; return HttpResponse.json({ token: 'buyer-token' }) }))
    renderWithProviders(<LoginSwitcher />)

    const user = await openMenu()
    await user.click(screen.getByRole('menuitemradio', { name: /Buyer/ }))
    await openMenu()

    expect(screen.getByRole('menuitemradio', { name: /Buyer.*Logging in…/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitemradio', { name: /Seller/ })).toHaveAttribute('aria-disabled', 'true')
    respond()
    expect(await screen.findByRole('button', { name: /^Active login: Buyer/ })).toBeInTheDocument()
  })

  it('stays on the previous login when the switch itself is refused', async () => {
    mockAreas([tenantArea()])
    setMockVariableOverrides('proj-1', [{ key: 'token_buyer', value: 'kept', environment_id: 'env-1' }])
    server.use(http.post(`${API}/auth-logins/:id/activate`, () => HttpResponse.json({ message: 'Server error' }, { status: 500 })))
    renderWithProviders(<LoginSwitcher />)

    const user = await openMenu()
    await user.click(screen.getByRole('menuitemradio', { name: /Buyer/ }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't switch to Buyer", { description: 'Still using Seller.' }))
    expect(screen.getByRole('button', { name: /^Active login: Seller/ })).toBeInTheDocument()
  })

  it("shows a login Send couldn't log in as Failed, with why, and names the environment", async () => {
    mockAreas([tenantArea()])
    useLoginSwitchStore.getState().setFailure(loginFailureKey('login-seller', 'env-1'), 'Login request failed (401): Invalid credentials')
    renderWithProviders(<LoginSwitcher />)

    expect(await screen.findByRole('button', { name: 'Active login: Seller (All endpoints), failed' })).toBeInTheDocument()
    await openMenu()
    expect(screen.getByText('Status in Staging')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: /Seller.*Failed.*Invalid credentials/ })).toBeInTheDocument()
  })

  it('logs the active login in again', async () => {
    mockAreas([tenantArea()])
    setMockVariableOverrides('proj-1', [{ key: 'token_seller', value: 'old', environment_id: 'env-1' }])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ token: 'new-seller-token' })))
    renderWithProviders(<LoginSwitcher />)

    const user = await openMenu()
    await user.click(screen.getByRole('menuitem', { name: 'Log in again as Seller' }))

    await waitFor(() => expect(mockVariableOverrides.find((o) => o.key === 'token_seller')?.value).toBe('new-seller-token'))
    expect(toast.success).toHaveBeenCalledWith('Logged in as Seller')
  })

  it('cycles the shown area’s logins with Alt+Shift+L', async () => {
    const activated = mockAreas([tenantArea()])
    setMockVariableOverrides('proj-1', [{ key: 'token_buyer', value: 'kept', environment_id: 'env-1' }])
    renderWithProviders(<LoginSwitcher />)
    await screen.findByRole('button', { name: /^Active login: Seller/ })

    fireEvent.keyDown(document, { key: 'L', code: 'KeyL', altKey: true, shiftKey: true })

    await waitFor(() => expect(activated).toEqual(['login-buyer']))
  })

  it("shows the login of the area that covers the active tab's endpoint", async () => {
    mockAreas([
      tenantArea(),
      makeAuthArea('proj-1', {
        id: 'area-landlord', name: 'Landlord API', is_default: false, endpoint_ids: ['endpoint-tenants'],
        logins: [makeAuthLogin('proj-1', { id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', token_variable_key: 'token_landlord' })],
      }),
    ])
    server.use(http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({
      data: [loginEndpoint, { ...loginEndpoint, id: 'endpoint-tenants', method: 'GET', path: '/tenants', name: 'Tenants' }],
    })))
    useUIStore.getState().openTab({ type: 'endpoint', id: 'endpoint-tenants', endpointId: 'endpoint-tenants', projectId: 'proj-1' })
    renderWithProviders(<LoginSwitcher />)

    expect(await screen.findByRole('button', { name: /^Active login: Landlord \(Landlord API\)/ })).toBeInTheDocument()
  })

  it('opens Project Settings → Auth from Manage logins…', async () => {
    mockAreas([tenantArea()])
    renderWithProviders(<LoginSwitcher />)

    const user = await openMenu()
    await user.click(screen.getByRole('menuitem', { name: 'Manage logins…' }))

    expect(useUIStore.getState().activeTabId).toBe('proj-1')
    expect(useUIStore.getState().activeProjectSettingsSubTab['proj-1']).toBe('auth')
  })
})
