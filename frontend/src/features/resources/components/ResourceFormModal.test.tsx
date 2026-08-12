import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockResources, mockProjects, mockCreatedResourceId } from '@/test/handlers'
import { ResourceFormModal } from './ResourceFormModal'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

describe('ResourceFormModal — create mode', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders "New Resource" title', () => {
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByText('New Resource')).toBeInTheDocument()
  })

  it('Create button is disabled when name is empty', () => {
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /create/i })).toBeDisabled()
  })

  it('submitting creates a resource and calls onSaved', async () => {
    const onSaved = vi.fn()
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={onSaved}
      />,
    )
    fireEvent.change(screen.getByLabelText('Resource name'), {
      target: { value: 'OrderResource' },
    })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockCreatedResourceId, name: 'OrderResource' }),
      )
    })
  })

  it('parent selector is populated with existing resources', () => {
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByLabelText('Parent resource')).toBeInTheDocument()
  })

  it('shows validation error message from API', async () => {
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json(
          { message: 'Name taken.', errors: { name: ['Name taken.'] } },
          { status: 422 },
        ),
      ),
    )
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'Dup' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Name taken.'))
  })

  it('shows "Saving…" while the create request is in flight', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        new Promise<Response>((res) => {
          resolve = () =>
            res(
              HttpResponse.json(
                { data: { ...mockResources[0], id: mockCreatedResourceId, name: 'NewRes' } },
                { status: 201 },
              ) as unknown as Response,
            )
        }),
      ),
    )

    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'NewRes' } })
    await user.click(screen.getByRole('button', { name: /create/i }))

    expect(screen.getByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled()

    resolve()
    await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
  })

  it('clears the previous error when the modal is closed and reopened', async () => {
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json(
          { message: 'Server error', errors: { name: ['Name already taken.'] } },
          { status: 422 },
        ),
      ),
    )

    const onOpenChange = vi.fn()
    const { rerender } = renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'Dup' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

    // Close the modal
    rerender(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open={false}
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )
    // Reopen
    rerender(
      <ResourceFormModal
        projectId={projectId}
        allResources={mockResources}
        open
        onOpenChange={onOpenChange}
        onSaved={vi.fn()}
      />,
    )

    // Stale error must be gone — mutation.reset() runs in the open useEffect
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ResourceFormModal — edit mode', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders "Edit Resource" title and pre-fills form', () => {
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        resource={mockResources[0]}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByText('Edit Resource')).toBeInTheDocument()
    expect(screen.getByDisplayValue('UserResource')).toBeInTheDocument()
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
      <ResourceFormModal
        projectId={projectId}
        resource={mockResources[0]} // UserResource (root)
        allResources={[...mockResources, otherRoot]} // + AdminResource (already a child)
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    // Open the parent resource select
    const parentTrigger = screen.getByRole('combobox', { name: /parent resource/i })
    await user.click(parentTrigger)

    // OrderResource (eligible root) must appear as an option
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'OrderResource' })).toBeInTheDocument(),
    )
    // UserResource (the resource being edited) must NOT appear
    expect(screen.queryByRole('option', { name: 'UserResource' })).not.toBeInTheDocument()
    // AdminResource already has a parent (UserResource) — selecting it would
    // both violate single-level inheritance and form a cycle
    expect(screen.queryByRole('option', { name: 'AdminResource' })).not.toBeInTheDocument()
  })

  it('edit mode: submitting PATCH calls onSaved with the updated data', async () => {
    const onSaved = vi.fn()
    const onOpenChange = vi.fn()
    renderWithProviders(
      <ResourceFormModal
        projectId={projectId}
        resource={mockResources[0]}
        allResources={mockResources}
        open
        onOpenChange={onOpenChange}
        onSaved={onSaved}
      />,
    )

    fireEvent.change(screen.getByLabelText('Resource name'), {
      target: { value: 'UpdatedUserResource' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'UpdatedUserResource' }),
      ),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('edit mode shows "Saving…" while the PATCH is in flight', async () => {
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
      <ResourceFormModal
        projectId={projectId}
        resource={mockResources[0]}
        allResources={mockResources}
        open
        onOpenChange={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'PatchedName' } })
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    expect(screen.getByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled()

    resolve()
    await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
  })
})
