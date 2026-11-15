import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { resetLoginSwitchStore } from '@/stores/loginSwitchStore'

import { makeAuthArea, makeAuthLogin, mockUser, setMockVariableOverrides } from '@/test/handlers'
import type { AuthArea } from '@/types/authArea'
import { RecordedLoginMismatch } from './RecordedLoginMismatch'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const API = 'http://localhost:8000/api'

const loginEndpoint = {
  id: 'endpoint-login', project_id: 'proj-1', folder_id: null, order: 0, resource_id: null,
  request_schema_id: null, method: 'POST', path: 'https://api.example.com/login', name: 'Login', description: null,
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

describe('RecordedLoginMismatch', () => {
  beforeEach(() => {
    resetUIStore()
    resetLoginSwitchStore()
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
  })

  it('shows the amber dot and Use Buyer when recorded differs from active', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    renderWithProviders(<RecordedLoginMismatch projectId="proj-1" areaId={areaId} recordedName="Buyer" activeName="Seller" />)
    expect(await screen.findByTitle('Recorded with Buyer')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Use Buyer' })).toBeInTheDocument()
  })

  it('Use Buyer activates login-buyer without a login call', async () => {
    const { activated, areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    setMockVariableOverrides('proj-1', [{ key: 'token_buyer', value: 'buyer-token', environment_id: 'env-1' }])
    renderWithProviders(<RecordedLoginMismatch projectId="proj-1" areaId={areaId} recordedName="Buyer" activeName="Seller" />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Use Buyer' }))
    await waitFor(() => expect(activated).toEqual(['login-buyer']))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows the dot only when the recorded login no longer exists', async () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    renderWithProviders(<RecordedLoginMismatch projectId="proj-1" areaId={areaId} recordedName="Ghost" activeName="Seller" />)
    expect(await screen.findByTitle('Recorded with Ghost')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use Ghost' })).not.toBeInTheDocument()
  })

  it('renders nothing when recorded equals active or is null', () => {
    const { areaId } = mockAreas([makeAuthArea('proj-1', { logins: [seller, buyer], active_login_id: seller.id })])
    const { container, unmount } = renderWithProviders(<RecordedLoginMismatch projectId="proj-1" areaId={areaId} recordedName="Seller" activeName="Seller" />)
    expect(container.firstChild).toBeNull()
    unmount()
    const { container: container2 } = renderWithProviders(<RecordedLoginMismatch projectId="proj-1" areaId={areaId} recordedName={null} activeName="Seller" />)
    expect(container2.firstChild).toBeNull()
  })
})