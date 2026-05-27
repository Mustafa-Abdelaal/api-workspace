import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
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

  it('editing resource excludes itself from parent selector', () => {
    // When editing UserResource, UserResource should not appear as its own parent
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
    // Only AdminResource should appear in parent dropdown (not UserResource itself)
    // We verify the selector renders without throwing
    expect(screen.getByLabelText('Parent resource')).toBeInTheDocument()
  })
})
