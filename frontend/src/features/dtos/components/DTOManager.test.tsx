import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

const TAB_ID = 'tab-1'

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

  it('shows the guided empty state with a plain-language subtitle and actions', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() =>
      expect(screen.getByText(/what your api expects in the body/i)).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /generate from body/i })).toBeInTheDocument()
  })

  it('renders the empty state without logging any console errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit />)
      await waitFor(() =>
        expect(screen.getByText(/what your api expects in the body/i)).toBeInTheDocument(),
      )
      expect(errorSpy).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('clicking Start blank fires POST and shows field editor', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument(),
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

    fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

    await waitFor(() =>
      expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument(),
    )
  })

  it('disables "Generate from body" when there is no request body draft for the tab', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /generate from body/i })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /generate from body/i })).toBeDisabled()
  })
})

describe('DTOManager — DTO exists', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows DTO description and field table', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() =>
      expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument(),
    )
    expect(screen.getByLabelText('DTO description')).toBeInTheDocument()
  })

  it('loads and renders DTO fields', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => {
      const emailField = screen.queryByText('email')
      expect(emailField).toBeInTheDocument()
    })
  })

  it('Delete Schema triggers confirm UI', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByText(/request schema \(dto\)/i))

    fireEvent.click(screen.getByRole('button', { name: /delete schema/i }))
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
  })

  it('Cancel in delete confirm restores normal view', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByText(/request schema \(dto\)/i))

    await user.click(screen.getByRole('button', { name: /delete schema/i }))
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
    )
  })

  it('Save description button is disabled when the description has not changed', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByLabelText('DTO description'))
    // descInput initialises to mockDTO.description — no change → disabled
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled()
  })

  it('Save description button enables after editing the description', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByLabelText('DTO description'))

    fireEvent.change(screen.getByLabelText('DTO description'), {
      target: { value: 'Updated payload description' },
    })
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled()
  })

  it('clicking Save description fires PUT /dtos/:id with the new description', async () => {
    let callCount = 0
    let capturedBody: unknown
    server.use(
      http.put(`${API}/dtos/:dtoId`, async ({ request }) => {
        callCount++
        capturedBody = await request.json()
        return HttpResponse.json({ data: { ...mockDTO, description: 'Updated payload description' } })
      }),
    )

    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByLabelText('DTO description'))

    fireEvent.change(screen.getByLabelText('DTO description'), {
      target: { value: 'Updated payload description' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    await waitFor(() => expect(callCount).toBe(1))
    expect(capturedBody).toMatchObject({ description: 'Updated payload description' })
  })

  it('Create Schema error state is shown when the POST fails', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, ({ params }) => {
        if (params.endpointId === endpointWithoutDTO.id) {
          return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
        }
        return HttpResponse.json({ data: mockDTO })
      }),
      http.post(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Server error' }, { status: 500 }),
      ),
    )

    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByRole('button', { name: /^start blank$/i }))

    fireEvent.click(screen.getByRole('button', { name: /^start blank$/i }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/failed to create schema/i),
    )
  })

  it('cache reactivity: setQueryData with DTO fields triggers re-render', async () => {
    const { queryClient } = renderWithProviders(
      <DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />,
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

describe('DTOManager — shared-edit confirmation', () => {
  const sharedDto = {
    ...mockDTO,
    used_by_count: 2,
    used_by: [
      { id: mockEndpoints[1].id, name: null, method: 'POST', path: '/users' },
      { id: 'other-endpoint-id', name: null, method: 'PUT', path: '/users/:id' },
    ],
  }

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, ({ params }) => {
        if (params.endpointId === endpointWithoutDTO.id) {
          return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
        }
        return HttpResponse.json({ data: sharedDto })
      }),
    )
  })

  it('shows a confirmation dialog listing affected endpoints instead of saving immediately', async () => {
    let callCount = 0
    server.use(
      http.put(`${API}/dtos/:dtoId`, async () => {
        callCount++
        return HttpResponse.json({ data: { ...sharedDto, description: 'Updated payload description' } })
      }),
    )

    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByLabelText('DTO description'))

    fireEvent.change(screen.getByLabelText('DTO description'), {
      target: { value: 'Updated payload description' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    expect(await screen.findByText(/this schema is used elsewhere/i)).toBeInTheDocument()
    expect(screen.getByText(/post \/users/i)).toBeInTheDocument()
    expect(screen.getByText(/put \/users\/:id/i)).toBeInTheDocument()
    expect(callCount).toBe(0)
  })

  it('commits the edit after confirming "Save anyway"', async () => {
    let callCount = 0
    server.use(
      http.put(`${API}/dtos/:dtoId`, async () => {
        callCount++
        return HttpResponse.json({ data: { ...sharedDto, description: 'Updated payload description' } })
      }),
    )

    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByLabelText('DTO description'))

    fireEvent.change(screen.getByLabelText('DTO description'), {
      target: { value: 'Updated payload description' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => screen.getByText(/this schema is used elsewhere/i))

    fireEvent.click(screen.getByRole('button', { name: /save anyway/i }))

    await waitFor(() => expect(callCount).toBe(1))
  })

  it('cancelling the confirmation does not commit the edit', async () => {
    let callCount = 0
    server.use(
      http.put(`${API}/dtos/:dtoId`, async () => {
        callCount++
        return HttpResponse.json({ data: sharedDto })
      }),
    )

    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => screen.getByLabelText('DTO description'))

    fireEvent.change(screen.getByLabelText('DTO description'), {
      target: { value: 'Updated payload description' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => screen.getByText(/this schema is used elsewhere/i))

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }))

    await waitFor(() =>
      expect(screen.queryByText(/this schema is used elsewhere/i)).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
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
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    // DTOManager renders Skeleton while fetching — expect the content to not be there yet
    expect(screen.queryByText(/request schema \(dto\)/i)).not.toBeInTheDocument()
  })
})

describe('DTOManager — role gating', () => {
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

  it('empty state hides Start blank / Generate from body when canEdit is false', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit={false} />)
    await waitFor(() => expect(screen.getByText(/no request schema defined yet/i)).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /^start blank$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate from body/i })).not.toBeInTheDocument()
  })

  it('existing DTO hides Delete Schema and Save, shows read-only description when canEdit is false', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit={false} />)
    await waitFor(() => screen.getByText(/request schema \(dto\)/i))
    expect(screen.queryByRole('button', { name: /delete schema/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('DTO description')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument()
  })
})
