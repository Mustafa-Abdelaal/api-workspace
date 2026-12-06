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

/** Opens the inline description editor, replaces its text and commits with Enter. */
async function editDescription(user: ReturnType<typeof userEvent.setup>, value: string) {
  await user.click(await screen.findByRole('button', { name: /description/i }))
  const input = screen.getByRole('textbox', { name: 'Request body description' })
  await user.clear(input)
  await user.type(input, `${value}{Enter}`)
}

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
      expect(screen.getByText(/no request schema yet/i)).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /^start blank$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /generate from body/i })).toBeInTheDocument()
  })

  it('says a GET usually has no body instead of offering a Generate button that can never run', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit method="GET" />)

    expect(await screen.findByText(/GET requests usually don’t carry a body/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate from body/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^add one anyway$/i })).toBeInTheDocument()
  })

  it('keeps the Generate action on a POST with no schema yet', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit method="POST" />)

    expect(await screen.findByRole('button', { name: /generate from body/i })).toBeInTheDocument()
    expect(screen.queryByText(/don’t carry a body/i)).not.toBeInTheDocument()
  })

  it('renders the empty state without logging any console errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      renderWithProviders(<DTOManager endpointId={endpointWithoutDTO.id} tabId={TAB_ID} canEdit />)
      await waitFor(() =>
        expect(screen.getByText(/no request schema yet/i)).toBeInTheDocument(),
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
      expect(screen.getByRole('button', { name: 'Request body actions' })).toBeInTheDocument(),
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

  it('shows the description as inline text and the field table', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    expect(await screen.findByRole('heading', { name: 'Request body' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /description/i })).toBeInTheDocument()
    // The description is text until clicked — no always-visible input with its own Save button.
    expect(screen.queryByRole('textbox', { name: 'Request body description' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^save$/i })).not.toBeInTheDocument()
  })

  it('loads and renders DTO fields', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await waitFor(() => {
      const emailField = screen.queryByText('email')
      expect(emailField).toBeInTheDocument()
    })
  })

  it('Delete schema in the actions menu triggers confirm UI', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await user.click(await screen.findByRole('button', { name: 'Request body actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /delete schema/i }))
    expect(await screen.findByRole('button', { name: /^delete$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
  })

  it('Cancel in delete confirm restores normal view', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await user.click(await screen.findByRole('button', { name: 'Request body actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /delete schema/i }))
    await user.click(await screen.findByRole('button', { name: /cancel/i }))

    expect(screen.getByRole('heading', { name: 'Request body' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
    )
  })

  it('does not save when the description is opened and left unchanged', async () => {
    let callCount = 0
    server.use(http.put(`${API}/dtos/:dtoId`, () => { callCount++; return HttpResponse.json({ data: mockDTO }) }))
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await user.click(await screen.findByRole('button', { name: /description/i }))
    await user.keyboard('{Enter}')

    expect(callCount).toBe(0)
  })

  it('Escape cancels a description edit and returns focus to the description', async () => {
    let callCount = 0
    server.use(http.put(`${API}/dtos/:dtoId`, () => { callCount++; return HttpResponse.json({ data: mockDTO }) }))
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await user.click(await screen.findByRole('button', { name: /description/i }))
    await user.keyboard('changed{Escape}')

    expect(callCount).toBe(0)
    expect(screen.getByRole('button', { name: /description/i })).toHaveFocus()
  })

  it('clicking away from the description saves it', async () => {
    let capturedBody: unknown
    server.use(http.put(`${API}/dtos/:dtoId`, async ({ request }) => { capturedBody = await request.json(); return HttpResponse.json({ data: mockDTO }) }))
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await user.click(await screen.findByRole('button', { name: /description/i }))
    const input = screen.getByRole('textbox', { name: 'Request body description' })
    await user.clear(input)
    await user.type(input, 'Saved on blur')
    await user.click(screen.getByRole('heading', { name: 'Request body' }))

    await waitFor(() => expect(capturedBody).toMatchObject({ description: 'Saved on blur' }))
  })

  it('clearing the description saves it as null', async () => {
    let capturedBody: unknown
    server.use(http.put(`${API}/dtos/:dtoId`, async ({ request }) => { capturedBody = await request.json(); return HttpResponse.json({ data: { ...mockDTO, description: null } }) }))
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await user.click(await screen.findByRole('button', { name: /description/i }))
    await user.clear(screen.getByRole('textbox', { name: 'Request body description' }))
    await user.keyboard('{Enter}')

    await waitFor(() => expect(capturedBody).toEqual({ description: null }))
  })

  it('pressing Enter in the description fires PUT /dtos/:id with the new description', async () => {
    let callCount = 0
    let capturedBody: unknown
    server.use(
      http.put(`${API}/dtos/:dtoId`, async ({ request }) => {
        callCount++
        capturedBody = await request.json()
        return HttpResponse.json({ data: { ...mockDTO, description: 'Updated payload description' } })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)

    await editDescription(user, 'Updated payload description')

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
      expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t create the schema/i),
    )
  })

  it('cache reactivity: setQueryData with DTO fields triggers re-render', async () => {
    const { queryClient } = renderWithProviders(
      <DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />,
    )
    await screen.findByRole('heading', { name: 'Request body' })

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

    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await editDescription(user, 'Updated payload description')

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

    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await editDescription(user, 'Updated payload description')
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

    const user = userEvent.setup()
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit />)
    await editDescription(user, 'Updated payload description')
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
    expect(screen.queryByRole('heading', { name: 'Request body' })).not.toBeInTheDocument()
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

  it('existing DTO hides the actions menu and description editing when canEdit is false', async () => {
    renderWithProviders(<DTOManager endpointId={endpointWithDTO.id} tabId={TAB_ID} canEdit={false} />)
    await screen.findByRole('heading', { name: 'Request body' })
    expect(screen.queryByRole('button', { name: 'Request body actions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /description/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument()
  })
})
