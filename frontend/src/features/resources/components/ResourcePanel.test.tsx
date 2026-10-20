import { beforeEach, describe, it, expect } from 'vitest'
import { act, screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockResources, mockProjects, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { ResourcePanel, RESOURCES_COLLAPSE_THRESHOLD } from './ResourcePanel'
import type { Resource } from '@/types/resource'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

describe('ResourcePanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('renders section header', () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    expect(screen.getByText('Resources')).toBeInTheDocument()
  })

  it('shows loading skeletons while fetching', () => {
    server.use(
      http.get(`${API}/projects/:projectId/resources`, async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    // Skeletons present — content not yet rendered
    expect(screen.queryByText('UserResource')).not.toBeInTheDocument()
  })

  it('renders resource list after fetch', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => {
      expect(screen.getByText('UserResource')).toBeInTheDocument()
      expect(screen.getByText('AdminResource')).toBeInTheDocument()
    })
  })

  it('child resource shows parent inheritance arrow', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('AdminResource'))
    expect(screen.getByText(/↳ UserResource/)).toBeInTheDocument()
  })

  it('shows empty state when no resources', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() =>
      expect(screen.getByText(/no resources yet/i)).toBeInTheDocument(),
    )
  })

  it('+ button opens the create modal', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))
    fireEvent.click(screen.getByRole('button', { name: /new resource/i }))
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toBeInTheDocument(),
    )
  })

  it('delete button shows inline confirm', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    const deleteBtn = screen.getAllByRole('button', { name: /delete resource/i })[0]
    fireEvent.click(deleteBtn)

    // The confirm renders "Delete <span>UserResource</span>?" — match by the destructive
    // button and the resource name which is still in the confirm row.
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument()
    expect(screen.getByText('UserResource')).toBeInTheDocument()
  })

  it('shows what uses the resource and disables Delete when it is in use', async () => {
    server.use(
      http.get(`${API}/resources/:id/usages`, () =>
        HttpResponse.json({
          data: {
            children: [],
            endpoints: [{ id: 'ep-1', name: 'List Users', method: 'GET', path: '/users' }],
            nested_in_fields: [],
          },
        }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    fireEvent.click(screen.getAllByRole('button', { name: /delete resource/i })[0])

    await waitFor(() => expect(screen.getByText(/GET \/users/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeDisabled()
  })

  it('names an endpoint whose response key nests the resource as an Endpoint', async () => {
    server.use(
      http.get(`${API}/resources/:id/usages`, () =>
        HttpResponse.json({
          data: {
            children: [],
            endpoints: [],
            nested_in_fields: [{ field_name: 'user', parent_type: 'endpoint', parent_id: 'ep-9', parent_name: 'Me' }],
          },
        }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    fireEvent.click(screen.getAllByRole('button', { name: /delete resource/i })[0])

    expect(await screen.findByText(/Field "user" on Endpoint "Me"/)).toBeInTheDocument()
  })

  it('leaves Delete enabled when the resource has no usages', async () => {
    server.use(
      http.get(`${API}/resources/:id/usages`, () =>
        HttpResponse.json({ data: { children: [], endpoints: [], nested_in_fields: [] } }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    fireEvent.click(screen.getAllByRole('button', { name: /delete resource/i })[0])

    await waitFor(() => expect(screen.queryByText(/checking what uses this resource/i)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^delete$/i })).not.toBeDisabled()
  })

  it('cancel on delete confirm restores list', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    const deleteBtn = screen.getAllByRole('button', { name: /delete resource/i })[0]
    fireEvent.click(deleteBtn)
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))

    expect(screen.getByText('UserResource')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
  })

  it('confirming delete fires the mutation and removes the resource from the list', async () => {
    let deleteCallCount = 0
    server.use(
      http.delete(`${API}/resources/:id`, () => {
        deleteCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )

    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    // Wait for the initial list to render
    await waitFor(() => screen.getByText('UserResource'))

    // Now set up the GET override so the re-fetch after deletion returns the trimmed list
    server.use(
      http.get(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json({
          data: mockResources.filter((r) => r.id !== mockResources[0].id),
        }),
      ),
    )

    // Click delete on the first resource (UserResource)
    const deleteBtn = screen.getAllByRole('button', { name: /delete resource/i })[0]
    fireEvent.click(deleteBtn)

    // Confirm the deletion
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }))

    await waitFor(() => expect(screen.queryByText('UserResource')).not.toBeInTheDocument())
    expect(deleteCallCount).toBe(1)
  })

  it('clicking resource row opens the field manager dialog', async () => {
    // Override fields handlers to return empty so dialog loads fast
    server.use(
      http.get(`${API}/resources/:resourceId/fields`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    fireEvent.click(screen.getByRole('button', { name: /open resource UserResource/i }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
  })

  it('opening the field manager via the store (e.g. from EndpointSummaryCard) shows the same dialog', async () => {
    // Proves the dialog is driven by shared Zustand state, not local component state —
    // an external trigger (any component calling openResourceFieldManager) must open it too.
    server.use(
      http.get(`${API}/resources/:resourceId/fields`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    useUIStore.getState().openResourceFieldManager(mockResources[0].id)
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
  })

  it('error state shown when fetch fails', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() =>
      expect(screen.getByText(/failed to load resources/i)).toBeInTheDocument(),
    )
  })

  it('two resources are independently listed (multi-state regression)', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => {
      expect(screen.getByText('UserResource')).toBeInTheDocument()
      expect(screen.getByText('AdminResource')).toBeInTheDocument()
    })
    // Expanding one should not affect the other's presence
    expect(screen.getAllByRole('button', { name: /open resource/i })).toHaveLength(
      mockResources.filter((r) => r.project_id === projectId).length,
    )
  })

  it('cache reactivity: setQueryData update is reflected in the list', async () => {
    const { queryClient } = renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('UserResource'))

    queryClient.setQueryData(['resources', projectId], [
      ...mockResources,
      {
        id: 'new-rsrc',
        project_id: projectId,
        parent_id: null,
        name: 'PaymentResource',
        description: null,
        created_at: '2026-05-27T00:00:00.000000Z',
        updated_at: '2026-05-27T00:00:00.000000Z',
      },
    ])

    await waitFor(() => expect(screen.getByText('PaymentResource')).toBeInTheDocument())
  })

  it('hides New resource button and per-row Delete icon when canEdit is false, but rows stay openable', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit={false} />)
    await waitFor(() => screen.getByText('UserResource'))
    expect(screen.queryByRole('button', { name: /new resource/i })).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /delete resource/i })).toHaveLength(0)
    expect(screen.getByRole('button', { name: /open resource UserResource/i })).toBeInTheDocument()
  })

  // ── Sidebar filter + collapse (UX-sidebar-resources-unfiltered) ────────────

  function manyResources(count: number): Resource[] {
    return Array.from({ length: count }, (_, i) => ({
      ...mockResources[0],
      id: `01JRTEST000000RSRC1${String(i).padStart(6, '0')}`,
      parent_id: null,
      name: `Item${String(i).padStart(2, '0')}Resource`,
    }))
  }

  it('narrows the list to resources matching the sidebar endpoint filter and shows "N of M"', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('AdminResource'))
    expect(screen.getByRole('button', { name: /resources/i })).toHaveTextContent('Resources2')

    act(() => useUIStore.getState().setSidebarFilterQuery(projectId, 'adm'))

    expect(screen.getByText('AdminResource')).toBeInTheDocument()
    expect(screen.queryByText('UserResource')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /resources/i })).toHaveTextContent('1 of 2')

    act(() => useUIStore.getState().setSidebarFilterQuery(projectId, ''))
    expect(screen.getByText('UserResource')).toBeInTheDocument()
  })

  it('ignores another project\'s filter', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('AdminResource'))
    act(() => useUIStore.getState().setSidebarFilterQuery(mockProjects[1].id, 'adm'))
    expect(screen.getByText('UserResource')).toBeInTheDocument()
  })

  it('says nothing matches when the filter matches no resource', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('AdminResource'))
    act(() => useUIStore.getState().setSidebarFilterQuery(projectId, 'zzz'))
    expect(screen.getByText('No resources match “zzz”.')).toBeInTheDocument()
    expect(screen.queryByText('UserResource')).not.toBeInTheDocument()
  })

  it('starts expanded at or below the threshold, and the header collapses and re-opens it', async () => {
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('AdminResource'))
    const header = screen.getByRole('button', { name: /resources/i })
    expect(header).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /open resource UserResource/i })).not.toBeInTheDocument()

    fireEvent.click(header)
    expect(screen.getByRole('button', { name: /open resource UserResource/i })).toBeInTheDocument()
  })

  it('keeps each project\'s collapse choice when switching projects', async () => {
    const { rerender } = renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('AdminResource'))
    fireEvent.click(screen.getByRole('button', { name: /^resources/i }))
    expect(screen.getByRole('button', { name: /^resources/i })).toHaveAttribute('aria-expanded', 'false')

    rerender(<ResourcePanel projectId={mockProjects[1].id} canEdit />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^resources/i })).toHaveAttribute('aria-expanded', 'true'),
    )

    rerender(<ResourcePanel projectId={projectId} canEdit />)
    expect(screen.getByRole('button', { name: /^resources/i })).toHaveAttribute('aria-expanded', 'false')
  })

  it('starts collapsed above the threshold, showing the count, and a filter opens it to the matches', async () => {
    const resources = manyResources(RESOURCES_COLLAPSE_THRESHOLD + 1)
    server.use(
      http.get(`${API}/projects/:projectId/resources`, () => HttpResponse.json({ data: resources })),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    const header = screen.getByRole('button', { name: /^resources/i })
    await waitFor(() => expect(header).toHaveTextContent(`Resources${RESOURCES_COLLAPSE_THRESHOLD + 1}`))
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /open resource Item00Resource/i })).not.toBeInTheDocument()

    act(() => useUIStore.getState().setSidebarFilterQuery(projectId, 'item07'))
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /open resource Item07Resource/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /open resource Item08Resource/i })).not.toBeInTheDocument()

    // Collapsible while filtering; clearing the filter returns to the collapsed default.
    fireEvent.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'false')
    act(() => useUIStore.getState().setSidebarFilterQuery(projectId, ''))
    expect(header).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('ResourcePanel — source-managed Resources (ADR 038 §2)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('offers no Delete for an imported Resource in a synced project and opens it read-only with the reason', async () => {
    const imported: Resource = { ...mockResources[0], source: { key: 'UserResource' } }
    server.use(
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/projects/:projectId/resources`, () => HttpResponse.json({ data: [imported, mockResources[1]] })),
    )
    renderWithProviders(<ResourcePanel projectId={projectId} canEdit />)
    const open = await screen.findByRole('button', { name: 'Open resource UserResource (managed by sync)' })
    expect(screen.queryByRole('button', { name: 'Delete resource UserResource' })).not.toBeInTheDocument()
    // The hand-made one keeps its Delete.
    expect(screen.getByRole('button', { name: 'Delete resource AdminResource' })).toBeInTheDocument()

    fireEvent.click(open)
    expect(await screen.findByText('From OpenAPI, managed by sync.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Resource name')).not.toBeInTheDocument()
  })
})
