import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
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
        open
        onOpenChange={vi.fn()}
      />,
    )
    await waitFor(() => screen.getByText(/own fields/i))
    expect(screen.queryByText(/inherited from/i)).not.toBeInTheDocument()
  })

  it('Save button is disabled when no meta changes', async () => {
    renderWithProviders(
      <ResourceFieldManager
        resource={mockResources[0]}
        allResources={mockResources}
        projectId={projectId}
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
})
