import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

  it('copies an inherited field name from its row', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    renderWithProviders(<InheritanceMatrix resource={mockResources[1]} allResources={mockResources} />)
    const name = mockResourceFields.find((f) => f.fieldable_id === mockResources[0].id)!.name

    await user.click(await screen.findByRole('button', { name: `Copy field name ${name}` }))
    expect(writeText).toHaveBeenCalledWith(name)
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

  it('shows loading skeleton while parent fields are being fetched', async () => {
    const { server } = await import('@/test/server')
    const { http } = await import('msw')
    server.use(
      http.get('http://localhost:8000/api/resources/:resourceId/fields', async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )

    renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[1]} // AdminResource — has parent_id
        allResources={mockResources}
      />,
    )

    // The "Inherited from" header is immediately visible
    expect(screen.getByText(/inherited from/i)).toBeInTheDocument()
    expect(screen.getByText('UserResource')).toBeInTheDocument()

    // But no field data is rendered yet (still fetching)
    expect(screen.queryByText('id')).not.toBeInTheDocument()
    expect(screen.queryByText('name')).not.toBeInTheDocument()
    // The empty-state message must also be absent (that only appears after fetch completes)
    expect(screen.queryByText(/parent has no fields defined/i)).not.toBeInTheDocument()
  })

  // 2026-08-20 UX audit P2-5 — a field name defined both on this resource and its
  // parent was previously undetectable from either table.
  it('flags an inherited field that is shadowed by one of this resource\'s own field names', async () => {
    renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[1]}
        allResources={mockResources}
        ownFieldNames={new Set(['id'])}
      />,
    )
    await waitFor(() => expect(screen.getByText('id')).toBeInTheDocument())
    expect(screen.getByLabelText('id is overridden by this resource\'s own field')).toBeInTheDocument()
    expect(screen.queryByLabelText('name is overridden by this resource\'s own field')).not.toBeInTheDocument()
  })

  it('flags no inherited field as shadowed when ownFieldNames is empty', async () => {
    renderWithProviders(
      <InheritanceMatrix
        resource={mockResources[1]}
        allResources={mockResources}
        ownFieldNames={new Set()}
      />,
    )
    await waitFor(() => expect(screen.getByText('id')).toBeInTheDocument())
    expect(screen.queryByLabelText(/is overridden by this resource's own field/)).not.toBeInTheDocument()
  })

  // Column parity with FieldTable's own-fields table (2026-08-20 UX audit P2-5 remainder).
  it('renders a Default column header and an inherited field\'s default value', async () => {
    const { server } = await import('@/test/server')
    const { http, HttpResponse } = await import('msw')
    server.use(
      http.get('http://localhost:8000/api/resources/:resourceId/fields', () =>
        HttpResponse.json({
          data: [{ ...mockResourceFields[0], default_value: 'unknown' }],
        }),
      ),
    )
    renderWithProviders(
      <InheritanceMatrix resource={mockResources[1]} allResources={mockResources} />,
    )
    await waitFor(() => expect(screen.getByText('unknown')).toBeInTheDocument())
    expect(screen.getByText('Default')).toBeInTheDocument()
  })
})
