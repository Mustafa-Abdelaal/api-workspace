import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { resetLoginSwitchStore, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import { makeAuthArea, makeAuthLogin, mockUser, setMockVariableOverrides } from '@/test/handlers'
import type { AuthArea } from '@/types/authArea'
import { InheritedLoginMenu } from './InheritedLoginMenu'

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
    http.get(`${API}/projects/proj-1/environments`, () =>
      HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Staging', is_active: true, is_local: false, expires_at: null, created_at: '', updated_at: '' }] }),
    ),
    http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
    http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [loginEndpoint] })),
    http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
  )
  return { activated, areaId: initial[0].id }
}

function renderMenu(areaId: string) {
  return renderWithProviders(<InheritedLoginMenu projectId="proj-1" areaId={areaId} label="Everything else · Seller" />)
}

describe('InheritedLoginMenu', () => {
  beforeEach(() => {
    resetUIStore()
    resetLoginSwitchStore()
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
  })

  it("lists the area's logins with their status under the area · login name", async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    setMockVariableOverrides('proj-1', [{ key: 'token_seller', value: 'seller-token', environment_id: 'env-1' }])
    renderMenu(areaId)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Everything else · Seller, logged in, switch login' }))
    expect(await screen.findByRole('menuitemradio', { name: /Seller.*Logged in/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: /Buyer.*Not logged in/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('menuitem', { name: 'Log in again as Seller' })).toBeInTheDocument()
    // The logins sit in a group named after the area, as in the top-bar switcher (the stock default area as All endpoints).
    expect(screen.getByRole('group', { name: 'All endpoints' })).toBeInTheDocument()
  })

  it('logs in first, then switches, like the top-bar switcher', async () => {
    const { activated, areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ token: 'buyer-token' })))
    renderMenu(areaId)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /switch login$/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /Buyer/ }))

    await waitFor(() => expect(activated).toEqual(['login-buyer']))
    expect(toast.success).toHaveBeenCalledWith('Logged in as Buyer')
  })

  it('stays on the previous login when the login fails', async () => {
    const { activated, areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ message: 'Invalid credentials' }, { status: 401 })))
    renderMenu(areaId)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /switch login$/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /Buyer/ }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(activated).toEqual([])
  })

  it('logs the active login in again', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    setMockVariableOverrides('proj-1', [{ key: 'token_seller', value: 'old', environment_id: 'env-1' }])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ token: 'fresh' })))
    renderMenu(areaId)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /switch login$/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log in again as Seller' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Logged in as Seller'))
  })

  it('stays plain text when the area has one login with nothing to log in', async () => {
    const fixed = makeAuthLogin('proj-1', { id: 'login-fixed', name: 'Service', auth_type: 'bearer', auth_config: { type: 'bearer', token: 'abc' } })
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [fixed], active_login_id: fixed.id })])
    const { queryClient } = renderMenu(areaId)

    // The areas must be in before "no menu" means anything: until then there is no area at all.
    await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey('proj-1'))).toBeDefined())
    expect(screen.getByText('Everything else · Seller')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /switch login$/ })).not.toBeInTheDocument()
  })

  it('is a menu for a single login that logs itself in, so it can be logged in again', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller], active_login_id: seller.id })])
    renderMenu(areaId)

    expect(await screen.findByRole('button', { name: 'Everything else · Seller, not logged in, switch login' })).toBeInTheDocument()
  })

  it('shows a warning icon and says failed when the last login attempt failed', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ message: 'Invalid credentials' }, { status: 401 })))
    renderMenu(areaId)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /switch login$/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log in again as Seller' }))

    expect(await screen.findByRole('button', { name: 'Everything else · Seller, failed, switch login' })).toBeInTheDocument()
  })

  it('spins while one of its logins is being logged in', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    let respond: () => void = () => {}
    const answered = new Promise<void>((resolve) => { respond = resolve })
    server.use(http.post(LOGIN_URL, async () => { await answered; return HttpResponse.json({ token: 'buyer-token' }) }))
    renderMenu(areaId)

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /switch login$/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /Buyer/ }))

    const trigger = await screen.findByRole('button', { name: /switch login$/ })
    await waitFor(() => expect(trigger.querySelector('.animate-spin')).not.toBeNull())
    respond()
    await waitFor(() => expect(trigger.querySelector('.animate-spin')).toBeNull())
  })

  it('does not spin for a login of another area', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    renderMenu(areaId)
    const trigger = await screen.findByRole('button', { name: /switch login$/ })
    act(() => { useLoginSwitchStore.getState().setPending('login-elsewhere') })
    expect(trigger.querySelector('.animate-spin')).toBeNull()
  })
})
