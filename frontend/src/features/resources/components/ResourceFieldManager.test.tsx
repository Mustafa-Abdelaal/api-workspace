import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockResources, mockResourceFields, mockProjects } from '@/test/handlers'
import { ResourceFieldManager } from './ResourceFieldManager'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

describe('ResourceFieldManager', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('opens the dialog when open=true', () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('UserResource')).toBeInTheDocument()
  })

  it('dialog is closed when open=false', () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open={false}
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders the own fields section', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => expect(screen.getByText(/own fields/i)).toBeInTheDocument())
  })

  it('loads and displays own fields from the query', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    const ownFields = mockResourceFields.filter(
      (f) => f.fieldable_id === mockResources[0].id,
    )
    for (const field of ownFields) {
      await waitFor(() => expect(screen.getByText(field.name)).toBeInTheDocument())
    }
  })

  it('shows InheritanceMatrix section for a child resource', async () => {
    // AdminResource has parent_id pointing to UserResource
    server.use(
      http.get(`${API}/resources/:resourceId/fields`, () =>
        HttpResponse.json({ data: mockResourceFields }),
      ),
    )
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[1]} // AdminResource with parent
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() =>
      expect(screen.getByText(/inherited from/i)).toBeInTheDocument(),
    )
  })

  it('does NOT show InheritanceMatrix for a root resource (no parent)', async () => {
    server.use(
      http.get(`${API}/resources/:resourceId/fields`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]} // UserResource — no parent
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByText(/own fields/i))
    expect(screen.queryByText(/inherited from/i)).not.toBeInTheDocument()
  })

  it('does not show a Nested Shapes section when no field links to another resource', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByText(/own fields/i))
    expect(screen.queryByText(/nested shapes/i)).not.toBeInTheDocument()
  })

  it('shows a Nested Shapes section that expands to reveal a linked resource\'s own fields', async () => {
    server.use(
      http.get(`${API}/resources/:resourceId/fields`, ({ params }) => {
        if (params.resourceId === mockResources[0].id) {
          return HttpResponse.json({
            data: [
              {
                ...mockResourceFields[0],
                name: 'owner',
                type: 'object',
                resource_id: mockResources[1].id,
              },
            ],
          })
        }
        return HttpResponse.json({ data: mockResourceFields })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => expect(screen.getByText(/nested shapes/i)).toBeInTheDocument())

    const toggle = await screen.findByRole('button', { name: /toggle adminresource shape/i })
    await user.click(toggle)

    await waitFor(() => expect(screen.getByText('name')).toBeInTheDocument())
  })

  it('parent selector excludes itself and any resource that already has a parent', async () => {
    const user = userEvent.setup()
    const otherRoot = {
      ...mockResources[0],
      id: 'other-root-resource',
      name: 'OrderResource',
      parent_id: null,
    }
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]} // UserResource (root)
        allResources={[...mockResources, otherRoot]} // + AdminResource (already a child)
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByLabelText('Resource name'))

    const parentTrigger = screen.getByRole('combobox', { name: /parent resource/i })
    await user.click(parentTrigger)

    // OrderResource (eligible root) must appear as an option
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'OrderResource' })).toBeInTheDocument(),
    )
    // UserResource (the resource being edited) must NOT appear
    expect(screen.queryByRole('option', { name: 'UserResource' })).not.toBeInTheDocument()
    // AdminResource already has a parent (UserResource) — would form a cycle
    expect(screen.queryByRole('option', { name: 'AdminResource' })).not.toBeInTheDocument()
  })

  it('Save button is disabled when no meta changes', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByLabelText('Resource name'))
    // No changes — Save should be disabled
    const saveBtn = screen.getByRole('button', { name: /^save$/i })
    expect(saveBtn).toBeDisabled()
  })

  it('Save button enables after name changes', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByLabelText('Resource name'))
    fireEvent.change(screen.getByLabelText('Resource name'), {
      target: { value: 'UpdatedName' },
    })
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled()
  })

  it('shows a Discard changes confirmation before closing with unsaved meta changes, and respects Cancel', async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={onOpenChange}
      />,
    )
    await waitFor(() => screen.getByLabelText('Resource name'))
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'UpdatedName' } })

    // Escape triggers the dialog's onOpenChange(false)
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(await screen.findByText('Discard changes')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Discard changes')).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('discards and closes when Discard is confirmed', async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={onOpenChange}
      />,
    )
    await waitFor(() => screen.getByLabelText('Resource name'))
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'UpdatedName' } })
    fireEvent.keyDown(document, { key: 'Escape' })

    await user.click(await screen.findByRole('button', { name: 'Discard' }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('closes without prompting when there are no unsaved meta changes', async () => {
    const onOpenChange = vi.fn()
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={onOpenChange}
      />,
    )
    await waitFor(() => screen.getByLabelText('Resource name'))
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByText('Discard changes')).not.toBeInTheDocument()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('clicking Save fires PATCH /resources/:id with the updated name', async () => {
    let callCount = 0
    let capturedBody: unknown
    server.use(
      http.patch(`${API}/resources/:id`, async ({ request }) => {
        callCount++
        capturedBody = await request.json()
        return HttpResponse.json({
          data: { ...mockResources[0], name: 'UpdatedResource' },
        })
      }),
    )

    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )

    await waitFor(() => screen.getByLabelText('Resource name'))

    fireEvent.change(screen.getByLabelText('Resource name'), {
      target: { value: 'UpdatedResource' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    await waitFor(() => expect(callCount).toBe(1))
    expect(capturedBody).toMatchObject({ name: 'UpdatedResource' })
  })

  it('Save button shows "Saving…" while the PATCH is in flight', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    server.use(
      http.patch(`${API}/resources/:id`, () =>
        new Promise<Response>((res) => {
          resolve = () =>
            res(
              HttpResponse.json({ data: mockResources[0] }) as unknown as Response,
            )
        }),
      ),
    )

    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit
        open
        onOpenChange={vi.fn()}
      />,
    )

    await waitFor(() => screen.getByLabelText('Resource name'))
    fireEvent.change(screen.getByLabelText('Resource name'), {
      target: { value: 'PendingName' },
    })
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    expect(screen.getByText('Saving…')).toBeInTheDocument()

    // Resolve so the test does not leave an open fetch
    resolve()
    await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
  })

  it('hides meta editor and Add field when canEdit is false', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
        canEdit={false}
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByText(/own fields/i))
    expect(screen.queryByLabelText('Resource name')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^save$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument()
  })
})
