import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockResources, mockResourceFields } from '@/test/handlers'
import { InheritanceMatrix } from './InheritanceMatrix'

describe('InheritanceMatrix', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders nothing when resource has no parent', () => {
    const { container } = renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[0]} // parent_id: null
        allResources={mockResources}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('shows "Inherited from" header when parent exists', async () => {
    renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[1]} // parent_id: mockResources[0].id
        allResources={mockResources}
      />,
    )
    expect(screen.getByText(/inherited from/i)).toBeInTheDocument()
    expect(screen.getByText('UserResource')).toBeInTheDocument()
  })

  it('renders the parent resource fields read-only', async () => {
    renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[1]}
        allResources={mockResources}
      />,
    )
    // Parent (mockResources[0]) has mockResourceFields with 'id' and 'name'
    await waitFor(() => {
      const expected = mockResourceFields.filter(
        (f) => f.fieldable_id === mockResources[0].id,
      )
      expected.forEach((f) => {
        expect(screen.getByTestId(`inherited-field-${f.id}`)).toBeInTheDocument()
      })
    })
  })

  it('shows empty message when parent has no fields', async () => {
    // Override handler to return empty for parent resource
    const { server } = await import('@/test/server')
    const { http, HttpResponse } = await import('msw')
    server.use(
      http.get('http://localhost:8000/api/resources/:resourceId/fields', () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[1]}
        allResources={mockResources}
      />,
    )
    await waitFor(() =>
      expect(screen.getByText(/parent has no fields defined/i)).toBeInTheDocument(),
    )
  })
})
