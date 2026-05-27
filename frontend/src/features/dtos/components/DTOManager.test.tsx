import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockDTO, mockDTOFields, mockEndpoints, mockCreatedDTOId } from '@/test/handlers'
import { DTOManager } from './DTOManager'

const API = 'http://localhost:8000/api'

// Endpoint that already has a DTO
const endpointWithDTO = mockEndpoints[1] // endpoint_id matches mockDTO.endpoint_id
// Endpoint that has no DTO
const endpointWithoutDTO = mockEndpoints[0]

describe('DTOManager — no DTO (empty state)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, ({ params }) => {
        if (params.endpointId === endpointWithoutDTO.id) {
          return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
        }
        return HttpResponse.json({ data: mockDTO })
      }),
    )
  })

  it('shows "No request schema defined" and Create Schema button', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} />)
    await waitFor(() =>
      expect(screen.getByText(/no request schema defined/i)).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /create schema/i })).toBeInTheDocument()
  })

  it('clicking Create Schema fires POST and shows field editor', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /create schema/i })).toBeInTheDocument(),
    )

    // After clicking, the mock POST returns a new DTO and the GET now returns it
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, ({ params }) => {
        if (params.endpointId === endpointWithoutDTO.id) {
          return HttpResponse.json({
            data: { ...mockDTO, id: mockCreatedDTOId, endpoint_id: endpointWithoutDTO.id },
          })
        }
        return HttpResponse.json({ data: mockDTO })
      }),
      http.get(`${API}/dtos/:dtoId/fields`, () => HttpResponse.json({ data: [] })),
    )

    fireEvent.click(screen.getByRole('button', { name: /create schema/i }))

    await waitFor(() =>
      expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument(),
    )
  })
})

describe('DTOManager — DTO exists', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows DTO description and field table', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} />)
    await waitFor(() =>
      expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument(),
    )
    expect(screen.getByLabelText('DTO description')).toBeInTheDocument()
  })

  it('loads and renders DTO fields', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} />)
    await waitFor(() => {
      const emailField = screen.queryByText('email')
      expect(emailField).toBeInTheDocument()
    })
  })

  it('Delete Schema triggers confirm UI', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} />)
    await waitFor(() => screen.getByText(/request schema \(dto\)/i))

    fireEvent.click(screen.getByRole('button', { name: /delete schema/i }))
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
  })

  it('Cancel in delete confirm restores normal view', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} />)
    await waitFor(() => screen.getByText(/request schema \(dto\)/i))

    fireEvent.click(screen.getByRole('button', { name: /delete schema/i }))
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))

    expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
  })

  it('cache reactivity: setQueryData with DTO fields triggers re-render', async () => {
    const { queryClient } = renderWithProviders(
      <DTOManager endpointId={endpointWithDTO.id} />,
    )
    await waitFor(() => screen.getByText(/request schema \(dto\)/i))

    const dtoFieldsKey = ['fields', 'dto', mockDTO.id]
    queryClient.setQueryData(dtoFieldsKey, [
      ...mockDTOFields,
      {
        id: 'injected-field',
        fieldable_id: mockDTO.id,
        fieldable_type: 'dto',
        name: 'injected_field',
        type: 'boolean',
        required: false,
        nullable: false,
        default_value: null,
        example: null,
        enum_values: null,
        created_at: '2026-01-01T00:00:00.000000Z',
        updated_at: '2026-01-01T00:00:00.000000Z',
      },
    ])

    await waitFor(() => expect(screen.getByText('injected_field')).toBeInTheDocument())
  })
})

describe('DTOManager — loading state', () => {
  it('shows skeleton while loading', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // Delay the handler to keep it loading
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} />)
    // DTOManager renders Skeleton while fetching — expect the content to not be there yet
    expect(screen.queryByText(/request schema \(dto\)/i)).not.toBeInTheDocument()
  })
})
