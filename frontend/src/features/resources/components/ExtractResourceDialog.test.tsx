import { beforeEach, describe, it, expect, vi } from 'vitest'
import { playUndo } from '@/lib/sakuga/playUndo'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockProjects, mockEndpoints, mockCreatedResourceId, mockResources } from '@/test/handlers'
import { ExtractResourceDialog } from './ExtractResourceDialog'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const endpointId = mockEndpoints[0].id
const TAB_ID = 'test-tab-1'

const SAMPLE_RESPONSE_BODY = JSON.stringify({
  id: '01JTEST000001',
  email: 'user@example.com',
  is_admin: false,
  score: 9.5,
  age: 30,
  avatar: null,
  tags: ['a', 'b'],
})

const NESTED_RESPONSE_BODY = JSON.stringify({
  token: 'abc123',
  user: {
    id: '1',
    email: 'a@b.com',
    role: { id: 'r1', name: 'admin' },
  },
  permissions: [
    { id: 'p1', action: 'read' },
    { id: 'p2', action: 'write' },
  ],
})

function seedResponse(body = SAMPLE_RESPONSE_BODY, status = 200) {
  useExecutionStore.setState({
    tabs: {
      [TAB_ID]: {
        status: 'success',
        response: { status, statusText: 'OK', headers: {}, body, durationMs: 42 },
        error: null,
        lastExecutedRequest: null,
      },
    },
  })
}

function renderDialog(props: Partial<React.ComponentProps<typeof ExtractResourceDialog>> = {}) {
  return renderWithProviders(
    <ExtractResourceDialog
      open={true}
      onClose={vi.fn()}
      tabId={TAB_ID}
      endpointId={endpointId}
      endpointName="Get User"
      projectId={projectId}
      {...props}
    />,
  )
}

describe('ExtractResourceDialog', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    seedResponse()
  })

  it('renders the dialog with title', () => {
    renderDialog()
    expect(screen.getByText('Save Response as Resource')).toBeInTheDocument()
  })

  it('pre-fills resource name from endpoint name', () => {
    renderDialog()
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('Get User')
  })

  it('renders detected scalar fields as checkboxes', () => {
    renderDialog()
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('is_admin')).toBeInTheDocument()
    expect(screen.getByText('score')).toBeInTheDocument()
    expect(screen.getByText('age')).toBeInTheDocument()
    // null field (avatar) inferred as string nullable
    expect(screen.getByText('avatar')).toBeInTheDocument()
  })

  it('shows array keys as skipped (non-checkable) with […] badge', () => {
    renderDialog()
    expect(screen.getByText('tags')).toBeInTheDocument()
    expect(screen.getByText('[…2]')).toBeInTheDocument()
  })

  it('all scalar fields are pre-checked', () => {
    renderDialog()
    // 6 checkboxes (id, email, is_admin, score, age, avatar — tags is skipped)
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(6)
    for (const cb of checkboxes) {
      expect(cb).toBeChecked()
    }
  })

  it('Create button is disabled when name is empty', () => {
    renderDialog()
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: /create resource/i })).toBeDisabled()
  })

  it('Create button is disabled when response has no selectable fields', () => {
    // Body with only array/object top-level keys → zero checkable fields → selectedKeys.size === 0
    seedResponse(JSON.stringify({ items: [1, 2, 3], meta: { page: 1 } }))
    renderDialog()
    expect(screen.getByRole('button', { name: /create resource/i })).toBeDisabled()
  })

  it('Create button is disabled when all pre-checked fields are manually unchecked', () => {
    renderDialog()
    const checkboxes = screen.getAllByRole('checkbox')
    for (const cb of checkboxes) {
      fireEvent.click(cb)
    }
    expect(screen.getByRole('button', { name: /create resource/i })).toBeDisabled()
  })

  it('shows a live "N of M selected" count', () => {
    renderDialog()
    expect(screen.getByText('6 of 6 selected')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(screen.getByText('5 of 6 selected')).toBeInTheDocument()
  })

  it('Select none unchecks every field', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /select none/i }))
    for (const cb of screen.getAllByRole('checkbox')) {
      expect(cb).not.toBeChecked()
    }
    expect(screen.getByText('0 of 6 selected')).toBeInTheDocument()
  })

  it('Select all re-checks every field after some are unchecked', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /select none/i }))
    fireEvent.click(screen.getByRole('button', { name: /select all/i }))
    for (const cb of screen.getAllByRole('checkbox')) {
      expect(cb).toBeChecked()
    }
    expect(screen.getByText('6 of 6 selected')).toBeInTheDocument()
  })

  it('shows a diff-style preview of what Create will submit, including opaque fields like tags', () => {
    renderDialog()
    expect(
      screen.getByText('Will create "Get User" — 7 fields: id, email, is_admin, score, age, avatar, +1 more'),
    ).toBeInTheDocument()
  })

  it('preview updates live as fields are unchecked and the name changes', () => {
    renderDialog()
    fireEvent.click(screen.getAllByRole('checkbox')[0]) // uncheck id
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: 'Renamed' } })
    expect(
      screen.getByText('Will create "Renamed" — 6 fields: email, is_admin, score, age, avatar, tags'),
    ).toBeInTheDocument()
  })

  it('preview truncates past 6 fields with a "+N more" suffix', () => {
    seedResponse(
      JSON.stringify({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 }),
    )
    renderDialog()
    expect(
      screen.getByText('Will create "Get User" — 8 fields: a, b, c, d, e, f, +2 more'),
    ).toBeInTheDocument()
  })

  it('preview falls back to "Untitled" when the name is empty', () => {
    renderDialog()
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: '' } })
    expect(screen.getByText(/^Will create "Untitled" —/)).toBeInTheDocument()
  })

  it('preview falls back to "Untitled" when the name is whitespace-only', () => {
    renderDialog()
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: '   ' } })
    expect(screen.getByText(/^Will create "Untitled" —/)).toBeInTheDocument()
  })

  it('no preview is shown when the response has no top-level fields', () => {
    seedResponse('[]')
    renderDialog()
    expect(screen.queryByText(/will create/i)).not.toBeInTheDocument()
  })

  it('closes when Cancel is clicked', () => {
    const onClose = vi.fn()
    renderDialog({ onClose })
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onClose).toHaveBeenCalled()
  })

  it('creates resource, batch fields, links endpoint, then closes', async () => {
    const onClose = vi.fn()
    renderDialog({ onClose })

    // Name is pre-filled; all fields pre-checked — just click Create
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('includes a scalar-array field (e.g. tags) as a plain untyped field instead of dropping it', async () => {
    const batchBodies: Array<{ fields?: Array<{ name?: string; type?: string; resource_id?: string | null }> }> = []
    server.use(
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request }) => {
        const body = (await request.json()) as {
          fields?: Array<{ name?: string; type?: string; resource_id?: string | null }>
        }
        batchBodies.push(body)
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
    )
    const onClose = vi.fn()
    renderDialog({ onClose })

    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    const tagsField = batchBodies[0]?.fields?.find((f) => f.name === 'tags')
    expect(tagsField).toMatchObject({ type: 'array' })
    expect(tagsField?.resource_id ?? null).toBe(null)
  })

  it('shows no-fields message when response body is not a JSON object', () => {
    seedResponse('[]')
    renderDialog()
    expect(
      screen.getByText(/no top-level fields detected/i),
    ).toBeInTheDocument()
  })

  it('shows no-fields message when no response present', () => {
    useExecutionStore.setState({ tabs: {} })
    renderDialog()
    expect(
      screen.getByText(/no top-level fields detected/i),
    ).toBeInTheDocument()
  })

  it('falls back to "New Resource" name when endpointName is null', () => {
    renderDialog({ endpointName: null })
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('New Resource')
  })

  it('shows an error state when resource creation fails', async () => {
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json({ message: 'Server error.' }, { status: 500 }),
      ),
    )
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    // Create button should re-enable after failure (mutation settles)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /create resource/i })).not.toBeDisabled(),
    )
  })

  // ── Nested tree walker (Phase 5.12 Track 7.5) ──────────────────────────────

  it('renders nested object and array-of-object branches in the tree', () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    expect(screen.getByText('user')).toBeInTheDocument()
    expect(screen.getByText('permissions')).toBeInTheDocument()
    expect(screen.getByText('role')).toBeInTheDocument()
    expect(screen.getByText('[…2]')).toBeInTheDocument()
  })

  it('blocks extracting a branch until its own nested branches are resolved', () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    const buttons = screen.getAllByRole('button', { name: /save as its own resource/i })
    expect(buttons).toHaveLength(3) // user, role (nested under user), permissions
    expect(buttons[0]).toBeDisabled() // user — blocked by its own nested 'role' branch
    expect(buttons[1]).not.toBeDisabled() // role — no nested branches of its own
    expect(buttons[2]).not.toBeDisabled() // permissions — no nested branches of its own
  })

  it('extracting a leaf nested branch unblocks extracting its parent branch', async () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    fireEvent.click(screen.getAllByRole('button', { name: /save as its own resource/i })[1])
    await waitFor(() => expect(screen.getByText('→ Role')).toBeInTheDocument())

    const buttons = screen.getAllByRole('button', { name: /save as its own resource/i })
    expect(buttons).toHaveLength(2) // role no longer shows an Extract button once resolved
    expect(buttons[0]).not.toBeDisabled() // user — now unblocked
  })

  it('Undo on an extracted branch deletes the created resource and reopens the branch', async () => {
    let deleteCalledWith: string | null = null
    server.use(
      http.delete(`${API}/resources/:id`, ({ params }) => {
        deleteCalledWith = params.id as string
        return new HttpResponse(null, { status: 204 })
      }),
    )
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    fireEvent.click(screen.getAllByRole('button', { name: /save as its own resource/i })[1]) // role
    await waitFor(() => expect(screen.getByText('→ Role')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^undo$/i }))

    await waitFor(() => expect(deleteCalledWith).toBe(mockCreatedResourceId))
    await waitFor(() => expect(screen.queryByText('→ Role')).not.toBeInTheDocument())
    // Branch reopens — extract/leave-opaque affordances for 'role' are back
    expect(screen.getAllByRole('button', { name: /leave opaque/i })).toHaveLength(3)
  })

  it('shows an error toast (not a silent no-op) when Undo tries to delete a still-referenced resource', async () => {
    const toastErrorSpy = vi.spyOn(toast, 'error')
    server.use(
      http.delete(`${API}/resources/:id`, () =>
        HttpResponse.json(
          { message: 'Validation failed.', errors: { resource: ["This resource cannot be deleted because it is nested inside another resource's field."] } },
          { status: 422 },
        ),
      ),
    )
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    fireEvent.click(screen.getAllByRole('button', { name: /save as its own resource/i })[1]) // role
    await waitFor(() => expect(screen.getByText('→ Role')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^undo$/i }))

    await waitFor(() =>
      expect(toastErrorSpy).toHaveBeenCalledWith("This resource cannot be deleted because it is nested inside another resource's field."),
    )
    // Delete failed — the extracted state is left exactly as it was, not silently cleared
    expect(screen.getByText('→ Role')).toBeInTheDocument()
    toastErrorSpy.mockRestore()
  })

  it('shows a success toast naming the endpoint link, with an Undo action, after creating the root resource', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))

    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        'Created "Get User" and linked it to this endpoint',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    toastSuccessSpy.mockRestore()
  })

  it('deletes the created root resource when the success toast\'s Undo action is clicked', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    let deleteCalledWith: string | null = null
    server.use(
      http.delete(`${API}/resources/:id`, ({ params }) => {
        deleteCalledWith = params.id as string
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())

    const options = toastSuccessSpy.mock.calls[0][1] as unknown as { action: { onClick: (e: unknown) => void } }
    const pressed = { currentTarget: document.createElement('button') }
    options.action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => expect(deleteCalledWith).toBe(mockCreatedResourceId))
    toastSuccessSpy.mockRestore()
  })

  it('Leave opaque marks a branch skipped, and Undo restores it to pending', () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    fireEvent.click(screen.getAllByRole('button', { name: /leave opaque/i })[0])
    expect(screen.getByText('kept as plain field')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /undo/i }))
    expect(screen.queryByText('kept as plain field')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /save as its own resource/i })).toHaveLength(3)
  })

  it('offers a "Use existing…" picker per branch, listing the project\'s own resources', async () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    const pickers = await screen.findAllByRole('combobox', { name: /use existing resource for/i })
    expect(pickers.length).toBeGreaterThan(0)
  })

  it('links a branch to an existing resource instead of creating a new one, and wires resource_id through to submission', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const rootBatches: Array<{ fields?: Array<{ name?: string; resource_id?: string | null }> }> = []
    server.use(
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request }) => {
        const body = (await request.json()) as { fields?: Array<{ name?: string; resource_id?: string | null }> }
        rootBatches.push(body)
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
    )
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog({ onClose })

    // 'permissions' has no nested branches of its own, so it's extractable/linkable
    // immediately without resolving anything else first.
    await user.click(await screen.findByRole('combobox', { name: /use existing resource for permissions/i }))
    await user.click(await screen.findByRole('option', { name: mockResources[0].name }))

    expect(screen.getByText(`= ${mockResources[0].name}`)).toBeInTheDocument()
    // No new resource was created for the linked branch — Save as its own Resource/Leave
    // opaque are gone there, replaced by the linked state. The other two branches
    // ('user' and its nested 'role') are still unresolved.
    expect(screen.queryAllByRole('button', { name: /save as its own resource/i })).toHaveLength(2)

    // Resolve the remaining branches bottom-up: 'role' (nested inside 'user', index 1 —
    // 'user' itself at index 0 isn't extractable yet) then 'user'.
    fireEvent.click(screen.getAllByRole('button', { name: /save as its own resource/i })[1])
    await waitFor(() => expect(screen.getByText('→ Role')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /save as its own resource/i }))
    await waitFor(() => expect(screen.getByText('→ User')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^create resource$/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    const rootBatch = rootBatches.find((b) => b.fields?.some((f) => f.name === 'permissions'))
    expect(rootBatch?.fields?.find((f) => f.name === 'permissions')?.resource_id).toBe(mockResources[0].id)
  })

  it('Undo on a linked branch clears the link without deleting the existing resource', async () => {
    const user = userEvent.setup()
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    await user.click(await screen.findByRole('combobox', { name: /use existing resource for permissions/i }))
    await user.click(await screen.findByRole('option', { name: mockResources[0].name }))
    expect(screen.getByText(`= ${mockResources[0].name}`)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /undo/i }))

    expect(screen.queryByText(`= ${mockResources[0].name}`)).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /use existing resource for permissions/i })).toBeInTheDocument()
  })

  it('performs a full bottom-up nested extraction session and wires resource_id through to submission', async () => {
    const onClose = vi.fn()
    const batchBodies: Array<{ fields?: Array<{ name?: string; type?: string; resource_id?: string | null }> }> = []
    server.use(
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request, params }) => {
        const body = (await request.json()) as {
          fields?: Array<{ name?: string; type?: string; resource_id?: string | null }>
        }
        batchBodies.push(body)
        const created = (body.fields ?? []).map((f, i) => ({
          id: `field-${String(params.resourceId)}-${i}`,
          fieldable_id: params.resourceId as string,
          fieldable_type: 'resource' as const,
          name: f.name ?? 'field',
          type: f.type ?? 'string',
          required: false,
          nullable: false,
          default_value: null,
          example: null,
          enum_values: null,
          resource_id: f.resource_id ?? null,
          created_at: '',
          updated_at: '',
        }))
        return HttpResponse.json({ data: created }, { status: 201 })
      }),
    )

    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog({ onClose })

    // Bottom-up: extract 'role' first (it has no nested branches of its own)
    fireEvent.click(screen.getAllByRole('button', { name: /save as its own resource/i })[1])
    await waitFor(() => expect(screen.getByText('→ Role')).toBeInTheDocument())

    // 'user' is now unblocked — extract it
    fireEvent.click(screen.getAllByRole('button', { name: /save as its own resource/i })[0])
    await waitFor(() => expect(screen.getByText('→ User')).toBeInTheDocument())

    // Leave 'permissions' opaque
    fireEvent.click(screen.getByRole('button', { name: /leave opaque/i }))

    fireEvent.click(screen.getByRole('button', { name: /^create resource$/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    const userBatch = batchBodies.find((b) => b.fields?.some((f) => f.name === 'role'))
    expect(userBatch?.fields?.find((f) => f.name === 'role')?.resource_id).toBe(mockCreatedResourceId)

    const rootBatch = batchBodies.find((b) => b.fields?.some((f) => f.name === 'user'))
    expect(rootBatch?.fields?.find((f) => f.name === 'user')?.resource_id).toBe(mockCreatedResourceId)
    // Left opaque, not extracted — still lands on the resource as a plain untyped field.
    const permissionsField = rootBatch?.fields?.find((f) => f.name === 'permissions')
    expect(permissionsField).toMatchObject({ type: 'array' })
    expect(permissionsField?.resource_id ?? null).toBe(null)
  })

  it('Create button shows "Creating…" while pending', async () => {
    let resolve!: () => void
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        new Promise<Response>((res) => {
          resolve = () => res(HttpResponse.json({ data: { id: mockCreatedResourceId, project_id: projectId, parent_id: null, name: 'Test', description: null, created_at: '', updated_at: '' } }, { status: 201 }) as unknown as Response)
        }),
      ),
    )

    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    expect(await screen.findByText('Creating…')).toBeInTheDocument()
    resolve()
  })

  const WRAPPED_LIST_BODY = JSON.stringify({
    data: [
      { id: 1, title: 'Dune', published_year: 1965 },
      { id: 2, title: 'Dune Messiah', published_year: 1969 },
    ],
  })

  it('wrapped list: pre-fills name Book and shows List in data', () => {
    seedResponse(WRAPPED_LIST_BODY)
    renderDialog({ endpointName: 'List Books' })
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('Book')
    expect(screen.getByText('List in data')).toBeInTheDocument()
  })

  it('wrapped list: offers item fields, no nested data row, preview', () => {
    seedResponse(WRAPPED_LIST_BODY)
    renderDialog({ endpointName: 'List Books' })
    for (const k of ['id', 'title', 'published_year']) {
      expect(screen.getByText(k)).toBeInTheDocument()
    }
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(3)
    for (const cb of checkboxes) expect(cb).toBeChecked()
    expect(screen.queryByRole('button', { name: /save as its own resource/i })).not.toBeInTheDocument()
    expect(screen.getByText('Will create "Book" — 3 fields: id, title, published_year')).toBeInTheDocument()
  })

  it('wrapped list: Create sends item fields and links as wrapped list', async () => {
    const onClose = vi.fn()
    const batchBodies: Array<{ fields?: Array<{ name?: string }> }> = []
    const patchBodies: unknown[] = []
    const resourceBodies: unknown[] = []
    server.use(
      http.post(`${API}/projects/:projectId/resources`, async ({ request }) => {
        resourceBodies.push(await request.json())
        return HttpResponse.json(
          { data: { id: mockCreatedResourceId, project_id: projectId, parent_id: null, name: 'Book', description: null, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request }) => {
        const body = (await request.json()) as { fields?: Array<{ name?: string }> }
        batchBodies.push(body)
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchBodies.push(await request.json())
        return HttpResponse.json({ data: mockEndpoints[0] })
      }),
    )
    seedResponse(WRAPPED_LIST_BODY)
    renderDialog({ endpointName: 'List Books', onClose })

    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    expect((resourceBodies[0] as { name?: string })?.name).toBe('Book')
    const names = batchBodies[0]?.fields?.map((f) => f.name)
    expect(names).toEqual(['id', 'title', 'published_year'])
    expect(patchBodies[0]).toMatchObject({ response_shape: 'list', response_wrapped: true })
  })

  it('wrapped list: disabled Create explains via title', () => {
    seedResponse(WRAPPED_LIST_BODY)
    renderDialog({ endpointName: 'List Books' })
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Title' } })
    const checkboxes = screen.getAllByRole('checkbox')
    for (const cb of checkboxes) fireEvent.click(cb)
    const btn = screen.getByRole('button', { name: /create resource/i })
    expect(btn).toBeDisabled()
    const wrapper = btn.parentElement as HTMLElement
    expect(wrapper.getAttribute('title')).toBe('Tick at least one field')
    fireEvent.change(input, { target: { value: '' } })
    expect(wrapper.getAttribute('title')).toBe('Name the Resource')
  })

  it('wrapped list: paginated {data:[{id:1}], meta:{page:1}} is not detected as wrapped (no List in data)', () => {
    seedResponse(JSON.stringify({ data: [{ id: 1 }], meta: { page: 1 } }))
    renderDialog({ endpointName: 'List Books' })
    expect(screen.queryByText('List in data')).not.toBeInTheDocument()
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('List Books')
  })

  it('wrapped list: plain {id:1} body keeps existing behaviour (no response_shape key)', async () => {
    const onClose = vi.fn()
    const patchBodies: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchBodies.push(await request.json())
        return HttpResponse.json({ data: mockEndpoints[0] })
      }),
    )
    seedResponse(JSON.stringify({ id: 1 }))
    renderDialog({ endpointName: 'Get User', onClose })
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const body = patchBodies[0] as Record<string, unknown>
    expect(body).toMatchObject({ response_wrapped: false })
    expect(body).not.toHaveProperty('response_shape')
  })

  it('wrapped list: nested object inside an item can be extracted', async () => {
    const onClose = vi.fn()
    const batchBodies: Array<{ fields?: Array<{ name?: string; resource_id?: string | null }> }> = []
    server.use(
      http.post(`${API}/projects/:projectId/resources`, async () =>
        HttpResponse.json(
          { data: { id: mockCreatedResourceId, project_id: projectId, parent_id: null, name: 'Author', description: null, created_at: '', updated_at: '' } },
          { status: 201 },
        ),
      ),
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request }) => {
        const body = (await request.json()) as { fields?: Array<{ name?: string; resource_id?: string | null }> }
        batchBodies.push(body)
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
      http.patch(`${API}/endpoints/:id`, async () => HttpResponse.json({ data: mockEndpoints[0] })),
    )
    seedResponse(JSON.stringify({ data: [{ id: 1, author: { name: 'Ada' } }] }))
    renderDialog({ endpointName: 'List Books', onClose })

    expect(screen.getByText('author')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /save as its own resource/i }))
    await waitFor(() => expect(screen.getByText('→ Author')).toBeInTheDocument())

    const btn = screen.getByRole('button', { name: /create resource/i })
    expect(btn).not.toBeDisabled()

    fireEvent.click(btn)
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    const rootBatch = batchBodies.find((b) => b.fields?.some((f) => f.name === 'id'))
    expect(rootBatch?.fields?.some((f) => f.name === 'author')).toBe(true)
  })

  const PAGINATED_BODY = JSON.stringify({
    data: [{ id: 1, title: 'Dune', published_year: 1965 }],
    links: { first: 'a', last: 'b', prev: null, next: null },
    meta: { current_page: 1, per_page: 15, total: 1 },
  })

  it('paginated: pre-fills name Book, shows Paginated marker, item fields only', () => {
    seedResponse(PAGINATED_BODY)
    renderDialog({ endpointName: 'List Books' })
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('Book')
    expect(screen.getByText('Paginated')).toBeInTheDocument()
    expect(screen.queryByText('List in data')).not.toBeInTheDocument()
    for (const k of ['id', 'title', 'published_year']) {
      expect(screen.getByText(k)).toBeInTheDocument()
    }
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(3)
    for (const cb of checkboxes) expect(cb).toBeChecked()
    // links/meta belong to the root tree, not the item node — no Nested objects rows for them.
    expect(screen.queryByText('Nested objects')).not.toBeInTheDocument()
    expect(screen.queryByText('links')).not.toBeInTheDocument()
    expect(screen.queryByText('meta')).not.toBeInTheDocument()
  })

  it('paginated: Create sends item fields and links as paginated', async () => {
    const onClose = vi.fn()
    const batchBodies: Array<{ fields?: Array<{ name?: string }> }> = []
    const patchBodies: unknown[] = []
    const resourceBodies: unknown[] = []
    server.use(
      http.post(`${API}/projects/:projectId/resources`, async ({ request }) => {
        resourceBodies.push(await request.json())
        return HttpResponse.json(
          { data: { id: mockCreatedResourceId, project_id: projectId, parent_id: null, name: 'Book', description: null, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request }) => {
        const body = (await request.json()) as { fields?: Array<{ name?: string }> }
        batchBodies.push(body)
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchBodies.push(await request.json())
        return HttpResponse.json({ data: mockEndpoints[0] })
      }),
    )
    seedResponse(PAGINATED_BODY)
    renderDialog({ endpointName: 'List Books', onClose })

    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    expect((resourceBodies[0] as { name?: string })?.name).toBe('Book')
    const names = batchBodies[0]?.fields?.map((f) => f.name)
    expect(names).toEqual(['id', 'title', 'published_year'])
    expect(patchBodies[0]).toMatchObject({ response_shape: 'paginated', response_wrapped: true })
  })

  it('paginated: an extra root key still shows Paginated and saves the key on the endpoint', async () => {
    const onClose = vi.fn()
    const batchBodies: Array<{ fields?: Array<{ name?: string }> }> = []
    const patchBodies: unknown[] = []
    const responseBatchBodies: unknown[] = []
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json(
          { data: { id: mockCreatedResourceId, project_id: projectId, parent_id: null, name: 'Book', description: null, created_at: '', updated_at: '' } },
          { status: 201 },
        ),
      ),
      http.post(`${API}/resources/:resourceId/fields/batch`, async ({ request }) => {
        batchBodies.push((await request.json()) as { fields?: Array<{ name?: string }> })
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchBodies.push(await request.json())
        return HttpResponse.json({ data: mockEndpoints[0] })
      }),
      http.get(`${API}/endpoints/:endpointId/response-fields`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/endpoints/:endpointId/response-fields/batch`, async ({ request }) => {
        responseBatchBodies.push(await request.json())
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
    )
    seedResponse(JSON.stringify({ ...JSON.parse(PAGINATED_BODY), success: true }))
    const firstDialog = renderDialog({ endpointName: 'List Books', onClose })

    expect(screen.getByText('Paginated')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    expect(batchBodies[0]?.fields?.map((f) => f.name)).toEqual(['id', 'title', 'published_year'])
    expect(patchBodies[0]).toMatchObject({ response_shape: 'paginated', response_wrapped: true })
    expect(responseBatchBodies).toEqual([
      { fields: [{ name: 'success', type: 'boolean', required: true, nullable: false }] },
    ])

    // Same paginator body without the extra key: the Paginated link still works but no
    // endpoint field is created. Kept in this test because the clean-body assertion alone
    // would also pass on the code before the extras-aware detector existed.
    firstDialog.unmount()
    responseBatchBodies.length = 0
    seedResponse(PAGINATED_BODY)
    renderDialog({ endpointName: 'List Books', onClose })
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2))

    expect(responseBatchBodies).toEqual([])
  })

})
