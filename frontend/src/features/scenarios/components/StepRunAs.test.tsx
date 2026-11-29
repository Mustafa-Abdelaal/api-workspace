import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { authAreasHandler, makeAuthArea, makeAuthLogin, mockUser } from '@/test/handlers'
import { StepRunAs } from './StepRunAs'

const API = 'http://localhost:8000/api'

const tenant = makeAuthArea('proj-1', {
  id: 'area-tenant',
  name: 'Tenant API',
  is_default: false,
  endpoint_ids: ['ep-tenant'],
  logins: [
    makeAuthLogin('proj-1', { id: 'login-seller', auth_area_id: 'area-tenant', name: 'Seller' }),
    makeAuthLogin('proj-1', { id: 'login-buyer', auth_area_id: 'area-tenant', name: 'Buyer', position: 1 }),
  ],
  active_login_id: 'login-buyer',
})
const everythingElse = makeAuthArea('proj-1', {
  logins: [makeAuthLogin('proj-1', { id: 'login-admin', name: 'Admin' })],
})

function mockAreas(areas = [everythingElse, tenant]) {
  server.use(
    authAreasHandler('proj-1', areas),
    http.get(`${API}/projects/proj-1/endpoints`, () =>
      HttpResponse.json({ data: [{ id: 'ep-tenant', project_id: 'proj-1', folder_id: null, method: 'GET', path: '/orders', name: 'Orders' }] }),
    ),
  )
}

function renderPicker(props: { endpointId?: string | null; value?: string | null; inherits?: boolean; onChange?: (id: string | null) => void } = {}) {
  return renderWithProviders(
    <StepRunAs
      stepKey="s1"
      projectId="proj-1"
      endpointId={props.endpointId === undefined ? 'ep-tenant' : props.endpointId}
      inherits={props.inherits ?? true}
      value={props.value ?? null}
      onChange={props.onChange ?? vi.fn()}
    />,
  )
}

describe('StepRunAs (ADR 039 §7)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows nothing while the areas load and when the project has one login', async () => {
    mockAreas([makeAuthArea('proj-1')])
    renderPicker()
    // Settled: the areas arrived and hold a single login.
    await waitFor(() => expect(screen.queryByText('Run as')).not.toBeInTheDocument())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('combobox', { name: 'Run as' })).not.toBeInTheDocument()
  })

  it('shows nothing when the areas fail to load', async () => {
    server.use(http.get(`${API}/projects/proj-1/auth-areas`, () => HttpResponse.json({ message: 'Server error' }, { status: 500 })))
    renderPicker()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('combobox', { name: 'Run as' })).not.toBeInTheDocument()
  })

  it("defaults to the active login of the step endpoint's area", async () => {
    mockAreas()
    renderPicker()
    expect(await screen.findByRole('combobox', { name: 'Run as' })).toHaveTextContent('Active login (Tenant API · Buyer)')
  })

  it("lists the step endpoint's area first, then the others", async () => {
    mockAreas()
    const user = userEvent.setup()
    renderPicker()

    await user.click(await screen.findByRole('combobox', { name: 'Run as' }))
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent)
    expect(options).toEqual(['Active login (Tenant API · Buyer)', 'Seller', 'Buyer', 'Admin'])
  })

  it('lists every area, default first, for a custom-URL step', async () => {
    mockAreas()
    const user = userEvent.setup()
    renderPicker({ endpointId: null })

    await user.click(await screen.findByRole('combobox', { name: 'Run as' }))
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent)
    expect(options).toEqual(['Active login (All endpoints · Admin)', 'Admin', 'Seller', 'Buyer'])
  })

  it('names the stock default area All endpoints in the list', async () => {
    mockAreas()
    const user = userEvent.setup()
    renderPicker({ endpointId: null })

    await user.click(await screen.findByRole('combobox', { name: 'Run as' }))
    expect(await screen.findByText('All endpoints')).toBeInTheDocument()
    expect(screen.queryByText('Everything else')).not.toBeInTheDocument()
  })

  it('picks a login, and goes back to the active login', async () => {
    mockAreas()
    const onChange = vi.fn()
    const user = userEvent.setup()
    const { rerender } = renderPicker({ onChange })

    await user.click(await screen.findByRole('combobox', { name: 'Run as' }))
    await user.click(await screen.findByRole('option', { name: 'Seller' }))
    expect(onChange).toHaveBeenCalledWith('login-seller')

    rerender(<StepRunAs stepKey="s1" projectId="proj-1" endpointId="ep-tenant" inherits value="login-seller" onChange={onChange} />)
    expect(screen.getByRole('combobox', { name: 'Run as' })).toHaveTextContent('Tenant API · Seller')
    await user.click(screen.getByRole('combobox', { name: 'Run as' }))
    await user.click(await screen.findByRole('option', { name: /^Active login/ }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it("explains how to pick a login in a tooltip on a disabled Run as control, and offers no picker", async () => {
    mockAreas()
    renderPicker({ inherits: false })
    const disabledRunAs = await screen.findByRole('button', { name: 'Run as' })
    expect(disabledRunAs).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByText('Set Auth to Inherit from Project to pick which login this step runs as.')).not.toBeInTheDocument()
    await userEvent.setup().hover(disabledRunAs)
    expect(await screen.findByText('Set Auth to Inherit from Project to pick which login this step runs as.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Run as' })).not.toBeInTheDocument()
  })

  it('reads a login that no longer exists as the active login', async () => {
    mockAreas()
    renderPicker({ value: 'login-deleted' })
    expect(await screen.findByRole('combobox', { name: 'Run as' })).toHaveTextContent('Active login (Tenant API · Buyer)')
  })
})
