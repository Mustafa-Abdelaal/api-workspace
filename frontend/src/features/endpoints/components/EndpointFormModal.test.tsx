import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockFolders, mockProjects, mockCreatedEndpointId, setMockGlobalVariables, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { EndpointFormModal } from './EndpointFormModal'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function renderCreateModal(onSaved = vi.fn(), onOpenChange = vi.fn()) {
  return renderWithProviders(
    <EndpointFormModal
      projectId={projectId}
      open={true}
      onOpenChange={onOpenChange}
      onSaved={onSaved}
    />,
  )
}

function renderEditModal(
  endpoint = mockEndpoints[0],
  onSaved = vi.fn(),
  onOpenChange = vi.fn(),
) {
  return renderWithProviders(
    <EndpointFormModal
      projectId={projectId}
      endpoint={endpoint}
      open={true}
      onOpenChange={onOpenChange}
      onSaved={onSaved}
    />,
  )
}

describe('EndpointFormModal — create mode', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('renders the "New Endpoint" title', () => {
    renderCreateModal()
    expect(screen.getByText('New Endpoint')).toBeInTheDocument()
  })

  it('has GET selected by default', () => {
    renderCreateModal()
    // The SelectTrigger shows the current value
    expect(screen.getByText('GET')).toBeInTheDocument()
  })

  it('disables Create button when path is empty', () => {
    renderCreateModal()
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
  })

  it('enables Create button when path has a value', async () => {
    const user = userEvent.setup()
    renderCreateModal()
    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/items')
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
  })

  it('calls onSaved and closes modal on successful create', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    const onOpenChange = vi.fn()
    renderCreateModal(onSaved, onOpenChange)

    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/items')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ id: mockCreatedEndpointId, path: '/items' }),
    ))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('shows "Saving…" while the request is in flight', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, () =>
        new Promise<Response>((res) => {
          resolve = () =>
            res(
              HttpResponse.json(
                {
                  data: {
                    ...mockEndpoints[0],
                    id: mockCreatedEndpointId,
                    path: '/items',
                  },
                },
                { status: 201 },
              ) as unknown as Response,
            )
        }),
      ),
    )

    renderCreateModal()
    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/items')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    expect(screen.getByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    // Resolve the pending request so it doesn't leave an open fetch after teardown
    resolve()
    await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
  })

  it('keeps modal open and shows an error on API failure', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json(
          { message: 'The path field is required.', errors: { path: ['The path field is required.'] } },
          { status: 422 },
        ),
      ),
    )
    renderCreateModal()
    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/bad')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('The path field is required.'),
    )
    expect(screen.getByText('New Endpoint')).toBeInTheDocument()
  })

  it('closes without saving when Cancel is clicked', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    const onOpenChange = vi.fn()
    renderCreateModal(onSaved, onOpenChange)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('clears the previous error when the modal is closed and reopened after a failed create', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json(
          { message: 'Server error', errors: { path: ['The path field is required.'] } },
          { status: 422 },
        ),
      ),
    )

    const onOpenChange = vi.fn()
    const { rerender } = renderWithProviders(
      <EndpointFormModal
        projectId={projectId}
        open={true}
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )

    // Cause a 422 error
    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/bad')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

    // Simulate the parent closing the modal (e.g., user pressed Cancel or Escape)
    rerender(
      <EndpointFormModal
        projectId={projectId}
        open={false}
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )

    // Simulate the parent reopening the modal for a new attempt
    rerender(
      <EndpointFormModal
        projectId={projectId}
        open={true}
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )

    // The stale error must be gone — mutation.reset() is called in the open useEffect
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not fire the create mutation when path is whitespace-only', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, () => {
        callCount++
        return HttpResponse.json({ data: mockEndpoints[0] }, { status: 201 })
      }),
    )
    renderCreateModal()
    // Type only whitespace — trimmed path is empty, Create should stay disabled
    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '   ')
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
    expect(callCount).toBe(0)
  })
})

describe('EndpointFormModal — edit mode', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // Regression: this modal only knows the legacy single-credential-variable subset of
  // auth_config. The Auth tab (AuthPanel) owns the full shape. Writing our subset
  // unconditionally wiped an Auth-tab-configured token whenever someone opened this
  // dialog just to rename or re-file an endpoint.
  it('does not send auth_config when only the name changed, preserving the Auth tab config', async () => {
    const user = userEvent.setup()
    const bearerEndpoint = {
      ...mockEndpoints[0],
      auth_type: 'bearer' as const,
      auth_config: { type: 'bearer' as const, token: '{{access_token}}' },
    }
    let payload: Record<string, unknown> | undefined
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: bearerEndpoint })
      }),
    )

    renderEditModal(bearerEndpoint)
    await user.type(screen.getByRole('textbox', { name: 'Endpoint name' }), ' renamed')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(payload).toBeDefined())
    expect(payload).not.toHaveProperty('auth_config')
    expect(payload!.auth_type).toBe('bearer')
  })

  it('does send auth_config when the auth type is actually changed', async () => {
    const user = userEvent.setup()
    const bearerEndpoint = {
      ...mockEndpoints[0],
      auth_type: 'bearer' as const,
      auth_config: { type: 'bearer' as const, token: '{{access_token}}' },
    }
    let payload: Record<string, unknown> | undefined
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: bearerEndpoint })
      }),
    )

    renderEditModal(bearerEndpoint)
    await user.click(screen.getByRole('combobox', { name: 'Authentication type' }))
    await user.click(await screen.findByRole('option', { name: 'No Auth' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(payload).toBeDefined())
    expect(payload).toHaveProperty('auth_config', null)
    expect(payload!.auth_type).toBe('none')
  })

  it('renders the "Edit Endpoint" title', () => {
    renderEditModal()
    expect(screen.getByText('Edit Endpoint')).toBeInTheDocument()
  })

  it('pre-fills the path with the existing endpoint path', () => {
    renderEditModal()
    expect(screen.getByRole('combobox', { name: 'Endpoint path' })).toHaveValue(mockEndpoints[0].path)
  })

  it('pre-fills the description', () => {
    renderEditModal()
    expect(screen.getByRole('textbox', { name: 'Endpoint description' })).toHaveValue(
      mockEndpoints[0].description,
    )
  })

  it('pre-fills the method select with the existing endpoint method', () => {
    renderEditModal(mockEndpoints[0]) // method: 'GET'
    // Target the method combobox by its label association.
    expect(screen.getByRole('combobox', { name: /method/i })).toHaveTextContent('GET')
  })

  it('pre-fills auth type select with the existing endpoint auth_type (bearer)', () => {
    renderEditModal(mockEndpoints[0]) // auth_type: 'bearer'
    expect(screen.getByRole('combobox', { name: /authentication type/i })).toHaveTextContent('Bearer Token')
  })

  it('pre-fills auth type select when endpoint.auth_type is none', () => {
    renderEditModal(mockEndpoints[1]) // auth_type: 'none'
    expect(screen.getByRole('combobox', { name: /authentication type/i })).toHaveTextContent('No Auth')
  })

  it('shows the credential variable field when auth_type is bearer', () => {
    renderEditModal(mockEndpoints[0]) // auth_type: 'bearer'
    expect(screen.getByRole('textbox', { name: 'Credential variable name' })).toBeInTheDocument()
  })

  it('hides the credential variable field when auth_type is none', () => {
    renderEditModal(mockEndpoints[1]) // auth_type: 'none'
    expect(screen.queryByRole('textbox', { name: 'Credential variable name' })).not.toBeInTheDocument()
  })

  it('calls PATCH on submit and invokes onSaved', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    const onOpenChange = vi.fn()
    renderEditModal(mockEndpoints[0], onSaved, onOpenChange)

    const pathInput = screen.getByRole('combobox', { name: 'Endpoint path' })
    await user.clear(pathInput)
    await user.type(pathInput, '/users/v2')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/users/v2' }),
    ))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('EndpointFormModal — source-managed endpoint (ADR 038 §2)', () => {
  const imported = { ...mockEndpoints[0], name: 'List users', source: { key: 'GET /users', removed_at: null } }

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('locks the source layer with a reason, keeps auth editable, and still saves', async () => {
    const user = userEvent.setup()
    let payload: Record<string, unknown> | undefined
    server.use(
      syncedProjectIntegrationsHandler(),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: imported })
      }),
    )
    renderEditModal(imported)

    expect(await screen.findByText('From OpenAPI, managed by sync.')).toBeInTheDocument()
    const name = screen.getByRole('textbox', { name: 'Endpoint name' })
    expect(name).toHaveAttribute('readonly')
    expect(name).toHaveAccessibleDescription(/Every push writes this endpoint.s name/)
    expect(screen.getByRole('textbox', { name: 'Endpoint path' })).toHaveAttribute('readonly')
    expect(screen.getByRole('textbox', { name: 'Endpoint description' })).toHaveAttribute('readonly')
    expect(screen.queryByRole('combobox', { name: 'Endpoint path' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Response Resource' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Request Schema (DTO)' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Authentication type' })).not.toBeDisabled()

    await user.type(name, ' renamed')
    expect(name).toHaveValue('List users')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(payload).toBeDefined())
    expect(payload!.name).toBe('List users')
  })

  it('offers the team notes beside the locked description and saves them', async () => {
    const user = userEvent.setup()
    let payload: Record<string, unknown> | undefined
    server.use(
      syncedProjectIntegrationsHandler(),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: imported })
      }),
    )
    renderEditModal({ ...imported, notes: 'Old note' })

    const notes = await screen.findByRole('textbox', { name: /^Notes/ })
    expect(notes).toHaveValue('Old note')
    await user.clear(notes)
    await user.type(notes, 'Call after onboarding.')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(payload).toBeDefined())
    expect(payload!.notes).toBe('Call after onboarding.')
  })

  it('offers no notes on a hand-made endpoint without any, and sends none', async () => {
    const user = userEvent.setup()
    let payload: Record<string, unknown> | undefined
    server.use(
      syncedProjectIntegrationsHandler(),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: mockEndpoints[0] })
      }),
    )
    renderEditModal(mockEndpoints[0])
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(payload).toBeDefined())
    expect(screen.queryByRole('textbox', { name: /^Notes/ })).not.toBeInTheDocument()
    expect(payload).not.toHaveProperty('notes')
  })

  it('leaves an imported endpoint editable in a project without an integration', async () => {
    const user = userEvent.setup()
    renderEditModal(imported)
    const name = screen.getByRole('textbox', { name: 'Endpoint name' })
    await user.type(name, '!')
    expect(name).toHaveValue('List users!')
    expect(screen.getByRole('combobox', { name: 'Endpoint path' })).toBeInTheDocument()
    expect(screen.queryByText('From OpenAPI, managed by sync.')).not.toBeInTheDocument()
  })
})

describe('EndpointFormModal — Request Schema (DTO) picker usage badge', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    server.use(
      http.get(`${API}/projects/:projectId/dtos`, () =>
        HttpResponse.json({
          data: [
            {
              id: 'dto-shared',
              endpoint_id: mockEndpoints[1].id,
              description: null,
              endpoint: { name: null, method: 'POST', path: '/users' },
              used_by_count: 2,
              used_by: [],
            },
            {
              id: 'dto-solo',
              endpoint_id: mockEndpoints[0].id,
              description: null,
              endpoint: { name: null, method: 'GET', path: '/items' },
              used_by_count: 1,
              used_by: [],
            },
          ],
        }),
      ),
    )
  })

  it('shows a usage badge only for DTOs referenced by more than one endpoint', async () => {
    const user = userEvent.setup()
    renderCreateModal()
    await user.click(screen.getByRole('button', { name: 'More options' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Request Schema (DTO)' }))

    await waitFor(() => expect(screen.getByText('POST /users')).toBeInTheDocument())
    expect(screen.getByText(/used in 2 apis/i)).toBeInTheDocument()
    expect(screen.getByText('GET /items')).toBeInTheDocument()
    expect(screen.queryByText(/used in 1 apis/i)).not.toBeInTheDocument()
  })
})

describe('EndpointFormModal — relative path Base URL warning', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('warns when a relative path is typed and no Project Base URL is configured', async () => {
    const user = userEvent.setup()
    renderCreateModal()

    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/users')

    expect(screen.getByText(/no base url is configured for this project/i)).toBeInTheDocument()
  })

  it('does not warn for an absolute URL path', async () => {
    const user = userEvent.setup()
    renderCreateModal()

    await user.type(
      screen.getByRole('combobox', { name: 'Endpoint path' }),
      'https://example.com/users',
    )

    expect(screen.queryByText(/no base url is configured for this project/i)).not.toBeInTheDocument()
  })

  it('does not warn when the Project has a Base URL configured', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: [{ ...mockProjects[0], base_url: 'https://api.example.com' }],
        }),
      ),
    )
    renderCreateModal()

    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/users')

    expect(screen.queryByText(/no base url is configured for this project/i)).not.toBeInTheDocument()
  })

  // `baseUrl` is reserved at Environment scope (2026-09-12) — it's project.base_url
  // itself, not a per-environment override, so an environment variable of that name no
  // longer suppresses this warning. Only a Global variable (or a session override) still
  // can, matching `resolveEffectiveBaseUrl`'s own remaining sources.
  it('does not warn when a Global baseUrl variable is set, but still warns for an environment one of the same name', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    setMockGlobalVariables([{ key: 'baseUrl', value: 'https://api.example.com' }])
    server.use(
      http.get(`${API}/environments/:envId/variables`, () =>
        HttpResponse.json({
          data: [
            {
              id: 'var-1',
              environment_id: 'env-1',
              key: 'baseUrl',
              value: 'https://env-only.example.com',
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
          ],
        }),
      ),
    )
    renderCreateModal()

    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/users')

    await waitFor(() =>
      expect(screen.queryByText(/no base url is configured for this project/i)).not.toBeInTheDocument(),
    )
  })

  it('still warns when only an environment baseUrl variable is set (no Project or Global one)', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    server.use(
      http.get(`${API}/environments/:envId/variables`, () =>
        HttpResponse.json({
          data: [
            {
              id: 'var-1',
              environment_id: 'env-1',
              key: 'baseUrl',
              value: 'https://api.example.com',
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
          ],
        }),
      ),
    )
    renderCreateModal()

    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/users')

    expect(screen.getByText(/no base url is configured for this project/i)).toBeInTheDocument()
  })
})

describe('EndpointFormModal — More options', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('create needs only method and path', async () => {
    const user = userEvent.setup()
    let payload: Record<string, unknown> | undefined
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { data: { ...mockEndpoints[0], id: mockCreatedEndpointId, path: '/users/{{id}}' } },
          { status: 201 },
        )
      }),
    )
    renderCreateModal()

    const pathInput = screen.getByRole('combobox', { name: 'Endpoint path' })
    const nameInput = screen.getByRole('textbox', { name: 'Endpoint name' })
    // Method + Path comes first; Name follows; everything else is behind More options
    expect(nameInput.compareDocumentPosition(pathInput) & Node.DOCUMENT_POSITION_PRECEDING).toBeGreaterThan(0)
    expect(screen.queryByRole('combobox', { name: 'Authentication type' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Response Resource' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Request Schema (DTO)' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Endpoint description' })).not.toBeInTheDocument()

    fireEvent.input(pathInput, { target: { value: '/users/{{id}}' } })
    expect(pathInput).toHaveDisplayValue('/users/{{id}}')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(payload).toBeDefined())
    expect(payload).toMatchObject({
      method: 'GET',
      path: '/users/{{id}}',
      name: null,
      auth_type: 'inherit',
      folder_id: null,
    })
  })

  it('More options opens the five hidden fields and submits them', async () => {
    const user = userEvent.setup()
    let payload: Record<string, unknown> | undefined
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockEndpoints[0], id: mockCreatedEndpointId } }, { status: 201 })
      }),
    )
    renderCreateModal()

    fireEvent.input(screen.getByRole('combobox', { name: 'Endpoint path' }), {
      target: { value: '/users' },
    })

    const more = screen.getByRole('button', { name: 'More options' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await user.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')

    await user.type(screen.getByRole('textbox', { name: 'Endpoint description' }), 'Lists users.')
    await user.click(screen.getByRole('combobox', { name: 'Authentication type' }))
    await user.click(await screen.findByRole('option', { name: 'No Auth' }))
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(payload).toBeDefined())
    expect(payload).toMatchObject({ description: 'Lists users.', auth_type: 'none' })
  })

  it('a closed folder choice is still submitted', async () => {
    const user = userEvent.setup()
    let payload: Record<string, unknown> | undefined
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockEndpoints[0], id: mockCreatedEndpointId } }, { status: 201 })
      }),
    )
    renderWithProviders(
      <EndpointFormModal
        projectId={projectId}
        defaultFolderId={mockFolders[0].id}
        open={true}
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'More options' })).toBeInTheDocument()
    fireEvent.input(screen.getByRole('combobox', { name: 'Endpoint path' }), {
      target: { value: '/users/{{id}}' },
    })
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(payload).toBeDefined())
    expect(payload).toMatchObject({ folder_id: mockFolders[0].id })
  })

  it('an error on a hidden field opens the section', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json(
          { message: 'Invalid.', errors: { request_schema_id: ['The selected request schema is invalid.'] } },
          { status: 422 },
        ),
      ),
    )
    renderCreateModal()

    await user.type(screen.getByRole('combobox', { name: 'Endpoint path' }), '/users')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('The selected request schema is invalid.'),
    )
    expect(screen.getByRole('button', { name: 'More options' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('combobox', { name: 'Request Schema (DTO)' })).toBeInTheDocument()
  })

  it('closes the section again when the dialog reopens', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const { rerender } = renderWithProviders(
      <EndpointFormModal
        projectId={projectId}
        open={true}
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'More options' }))
    expect(screen.getByRole('combobox', { name: 'Authentication type' })).toBeInTheDocument()

    rerender(
      <EndpointFormModal projectId={projectId} open={false} onOpenChange={onOpenChange} onSaved={vi.fn()} />,
    )
    rerender(
      <EndpointFormModal projectId={projectId} open={true} onOpenChange={onOpenChange} onSaved={vi.fn()} />,
    )

    expect(screen.queryByRole('combobox', { name: 'Authentication type' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More options' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('the request schema explanation is a tooltip', async () => {
    const user = userEvent.setup()
    renderCreateModal()
    await user.click(screen.getByRole('button', { name: 'More options' }))
    expect(screen.getByRole('button', { name: 'About request schema' })).toBeInTheDocument()
  })

  it('edit mode shows every field and no More options button', () => {
    renderEditModal()
    expect(screen.getByRole('textbox', { name: 'Endpoint description' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Authentication type' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Response Resource' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Request Schema (DTO)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More options' })).not.toBeInTheDocument()
  })
})
