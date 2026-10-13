import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, delay } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockResources } from '@/test/handlers'
import { ResourceUsedBy } from './ResourceUsedBy'
import type { Endpoint } from '@/types/endpoint'
import type { Resource, ResourceUsageNestedField } from '@/types/resource'

const API = 'http://localhost:8000/api'
const [userResource, adminResource] = mockResources
const orderResource: Resource = { ...userResource, id: '01JRTEST000000RSRC0000077', name: 'OrderResource', parent_id: null }
const current: Endpoint = { ...mockEndpoints[0], resource_id: userResource.id, name: 'List users' }
const other: Endpoint = { ...mockEndpoints[1], resource_id: userResource.id, name: 'Create user' }
const viaChild: Endpoint = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000099', method: 'GET', path: '/admins', name: 'List admins', resource_id: adminResource.id }
const unrelated: Endpoint = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000098', path: '/orders/stats', name: 'Order stats', resource_id: null }
const orders: Endpoint = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000097', method: 'GET', path: '/orders', name: 'List orders', resource_id: orderResource.id }
const withKey: Endpoint = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000096', method: 'GET', path: '/me', name: 'Me', resource_id: null }
const dtoOwner: Endpoint = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000095', method: 'POST', path: '/invites', name: 'Invite', resource_id: null }
const dtoReuser: Endpoint = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000094', method: 'PUT', path: '/invites/:id', name: 'Resend invite', resource_id: null, request_schema_id: '01JRTEST000000DTO00000055' }

function mockList(endpoints: Endpoint[]) {
  server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: endpoints })))
}

function mockNested(nested: ResourceUsageNestedField[]) {
  server.use(
    http.get(`${API}/resources/:id/usages`, () =>
      HttpResponse.json({ data: { children: [], endpoints: [], nested_in_fields: nested } }),
    ),
  )
}

function renderUsedBy(resources: Resource[] = mockResources) {
  return renderWithProviders(<ResourceUsedBy endpoint={current} resource={userResource} resources={resources} />)
}

describe('ResourceUsedBy', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('claims nothing while the endpoint list loads', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, async () => { await delay('infinite'); return HttpResponse.json({ data: [] }) }))
    const { container } = renderUsedBy()

    // Give the usages request time to settle: the list alone still holding back is what's tested.
    await new Promise((r) => setTimeout(r, 50))
    expect(container).toBeEmptyDOMElement()
  })

  it('says the usage is unknown when the endpoint list fails', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ message: 'Server error' }, { status: 500 })))
    renderUsedBy()

    expect(await screen.findByText('Usage unknown')).toBeInTheDocument()
    expect(screen.queryByText(/this endpoint only/i)).not.toBeInTheDocument()
  })

  it('says the usage is unknown when the Resource usages fail', async () => {
    mockList([current])
    server.use(http.get(`${API}/resources/:id/usages`, () => HttpResponse.json({ message: 'Server error' }, { status: 500 })))
    renderUsedBy()

    expect(await screen.findByText('Usage unknown')).toBeInTheDocument()
  })

  it('says only this endpoint uses the Resource when nothing else reaches it', async () => {
    mockList([current, unrelated])
    renderUsedBy()

    expect(await screen.findByText('Used by this endpoint only')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /used by/i })).not.toBeInTheDocument()
  })

  it('counts the endpoints returning the Resource or one that extends it, and lists them', async () => {
    mockList([current, other, viaChild, unrelated])
    const user = userEvent.setup()
    renderUsedBy()

    await user.click(await screen.findByRole('button', { name: 'Used by 3 endpoints' }))

    const list = await screen.findByRole('list', { name: 'Endpoints using UserResource' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['GETList users/usersthis one', 'POSTCreate user/users', 'GETList admins/adminsvia AdminResource'])
    expect(screen.getByText(/changes the contract of all of them/i)).toBeInTheDocument()
    // The open endpoint is named, not offered as a link to itself.
    expect(within(list).queryByRole('button', { name: /list users/i })).not.toBeInTheDocument()
  })

  it('counts the endpoints reached through a field that nests the Resource', async () => {
    mockList([current, unrelated, orders, withKey, dtoOwner, dtoReuser])
    mockNested([
      { field_name: 'customer', parent_type: 'resource', parent_id: orderResource.id, parent_name: 'OrderResource' },
      { field_name: 'user', parent_type: 'endpoint', parent_id: withKey.id, parent_name: 'Me' },
      { field_name: 'invitee', parent_type: 'dto', parent_id: '01JRTEST000000DTO00000055', parent_name: 'Invite' },
    ])
    server.use(
      http.get(`${API}/projects/:projectId/dtos`, () =>
        HttpResponse.json({
          data: [{ id: '01JRTEST000000DTO00000055', endpoint_id: dtoOwner.id, description: null, endpoint: { name: 'Invite', method: 'POST', path: '/invites' }, used_by_count: 2, used_by: [] }],
        }),
      ),
    )
    const user = userEvent.setup()
    renderUsedBy([...mockResources, orderResource])

    await user.click(await screen.findByRole('button', { name: 'Used by 5 endpoints' }))

    const rows = within(await screen.findByRole('list', { name: 'Endpoints using UserResource' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      'GETList users/usersthis one',
      'GETList orders/ordersin OrderResource.customer',
      'GETMe/mein its user key',
      "POSTInvite/invitesin its request body's invitee",
      "PUTResend invite/invites/:idin its request body's invitee",
    ])
  })

  it('opens another endpoint from the list', async () => {
    mockList([current, other])
    const user = userEvent.setup()
    renderUsedBy()

    await user.click(await screen.findByRole('button', { name: 'Used by 2 endpoints' }))
    await user.click(await screen.findByRole('button', { name: /create user/i }))

    expect(useUIStore.getState().openTabs.map((t) => t.endpointId)).toContain(other.id)
  })
})
