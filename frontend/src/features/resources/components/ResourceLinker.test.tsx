import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockResources, mockCreatedResourceId, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { server } from '@/test/server'
import { useUIStore } from '@/lib/store'
import { ResourceLinker } from './ResourceLinker'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'

/** Captures the PATCH body the linker's mutation sends, so a test can assert the linked shape. */
function capturePatches() {
  const bodies: Record<string, unknown>[] = []
  server.use(
    http.patch(`${API}/endpoints/:id`, async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ data: { ...mockEndpoints[0] } })
    }),
  )
  return bodies
}

const endpointNoResource: Endpoint = { ...mockEndpoints[0], resource_id: null }
const endpointWithResource: Endpoint = {
  ...mockEndpoints[0],
  resource_id: mockResources[0].id,
}

function renderLinker(endpoint: Endpoint = endpointNoResource, canEdit = true, onOpenExamples?: () => void) {
  return renderWithProviders(
    <ResourceLinker endpoint={endpoint} resources={mockResources} canEdit={canEdit} onOpenExamples={onOpenExamples} />,
  )
}

describe('ResourceLinker', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders the Select when no resource is linked', () => {
    renderLinker(endpointNoResource)
    expect(screen.getByRole('combobox', { name: /select or create resource/i })).toBeInTheDocument()
  })

  it('shows all resources plus the create option in the dropdown', async () => {
    renderLinker(endpointNoResource)
    fireEvent.click(screen.getByRole('combobox', { name: /select or create resource/i }))
    await waitFor(() => {
      expect(screen.getByText('UserResource')).toBeInTheDocument()
      expect(screen.getByText('AdminResource')).toBeInTheDocument()
      expect(screen.getByText('Create new…')).toBeInTheDocument()
    })
  })

  it('renders resource name and Unlink button when resource is linked', () => {
    renderLinker(endpointWithResource)
    expect(screen.getByText('UserResource')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /unlink/i })).toBeInTheDocument()
  })

  it('opens AlertDialog when Unlink is clicked', async () => {
    renderLinker(endpointWithResource)
    fireEvent.click(screen.getByRole('button', { name: /unlink/i }))
    await waitFor(() => {
      expect(screen.getByText('Unlink resource?')).toBeInTheDocument()
      expect(screen.getByText(/drift detection will be disabled/i)).toBeInTheDocument()
    })
  })

  it('closes AlertDialog when Cancel is clicked', async () => {
    renderLinker(endpointWithResource)
    fireEvent.click(screen.getByRole('button', { name: /unlink/i }))
    await waitFor(() => screen.getByText('Unlink resource?'))
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    await waitFor(() => {
      expect(screen.queryByText('Unlink resource?')).not.toBeInTheDocument()
    })
  })

  it('opens the linked Resource in the field manager from its edit button', () => {
    renderLinker(endpointWithResource)
    fireEvent.click(screen.getByRole('button', { name: 'Edit UserResource' }))
    expect(useUIStore.getState().fieldManagerResourceId).toBe(endpointWithResource.resource_id)
  })

  it('labels the open button View, not Edit, when canEdit is false', () => {
    renderLinker(endpointWithResource, false)
    fireEvent.click(screen.getByRole('button', { name: 'View UserResource' }))
    expect(screen.queryByRole('button', { name: 'Edit UserResource' })).not.toBeInTheDocument()
    expect(useUIStore.getState().fieldManagerResourceId).toBe(endpointWithResource.resource_id)
  })

  it('labels an imported Resource View in a synced project, even where the endpoint can link', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const resources = mockResources.map((r, i) => (i === 0 ? { ...r, source: { key: r.name } } : r))
    renderWithProviders(<ResourceLinker endpoint={endpointWithResource} resources={resources} canEdit />)
    expect(await screen.findByRole('button', { name: `View ${mockResources[0].name}` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /unlink/i })).toBeInTheDocument()
  })

  it('says no Resource is linked, instead of the Select, when canEdit is false and none is', () => {
    renderLinker(endpointNoResource, false)
    expect(screen.queryByRole('combobox', { name: /select or create resource/i })).not.toBeInTheDocument()
    expect(screen.getByText('No Resource linked')).toBeInTheDocument()
  })

  it('says the code defines no response shape for a synced endpoint', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const endpoint = { ...endpointNoResource, source: { key: 'GET /users', removed_at: null } }
    renderLinker(endpoint, false)
    expect(await screen.findByText('The code defines no response shape yet')).toBeInTheDocument()
    expect(screen.queryByText('No Resource linked')).not.toBeInTheDocument()
  })

  it('calls onOpenExamples when See examples is clicked', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const endpoint = { ...endpointNoResource, source: { key: 'GET /users', removed_at: null } }
    const onOpenExamples = vi.fn()
    renderWithProviders(
      <ResourceLinker endpoint={endpoint} resources={mockResources} canEdit={false} onOpenExamples={onOpenExamples} />,
    )
    expect(await screen.findByText('The code defines no response shape yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /see examples/i }))
    expect(onOpenExamples).toHaveBeenCalledTimes(1)
  })

  it('renders no See examples button when onOpenExamples is not given', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const endpoint = { ...endpointNoResource, source: { key: 'GET /users', removed_at: null } }
    renderLinker(endpoint, false)
    expect(await screen.findByText('The code defines no response shape yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /see examples/i })).not.toBeInTheDocument()
  })

  it('hides the Unlink button when canEdit is false and a resource is linked', () => {
    renderLinker(endpointWithResource, false)
    expect(screen.getByText('UserResource')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /unlink/i })).not.toBeInTheDocument()
  })

  it('links an existing Resource as a list when given a list shape', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderWithProviders(
      <ResourceLinker
        endpoint={endpointNoResource}
        resources={mockResources}
        canEdit
        listShape={{ response_shape: 'list', response_wrapped: true }}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'UserResource' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({
      resource_id: mockResources[0].id,
      response_shape: 'list',
      response_wrapped: true,
    })
  })

  it('links only the Resource when no list shape is given', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderLinker(endpointNoResource)
    await user.click(screen.getByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'UserResource' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ resource_id: mockResources[0].id })
    expect(bodies[0]).not.toHaveProperty('response_shape')
    expect(bodies[0]).not.toHaveProperty('response_wrapped')
  })

  it('links a newly created Resource as a list when given a list shape', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderWithProviders(
      <ResourceLinker
        endpoint={endpointNoResource}
        resources={mockResources}
        canEdit
        listShape={{ response_shape: 'list', response_wrapped: true }}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'Create new…' }))
    await user.type(await screen.findByLabelText('Resource name'), 'OrderResource')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({
      resource_id: mockCreatedResourceId,
      response_shape: 'list',
      response_wrapped: true,
    })
  })
})
