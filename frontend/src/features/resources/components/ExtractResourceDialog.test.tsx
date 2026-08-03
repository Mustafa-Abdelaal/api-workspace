import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockProjects, mockEndpoints, mockCreatedResourceId } from '@/test/handlers'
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
    expect(screen.getByText('Extract Response Resource')).toBeInTheDocument()
  })

  it('pre-fills resource name from endpoint name', () => {
    renderDialog()
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('GetUserResource')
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

  it('falls back to "NewResource" name when endpointName is null', () => {
    renderDialog({ endpointName: null })
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('NewResource')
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

    const buttons = screen.getAllByRole('button', { name: /extract as resource/i })
    expect(buttons).toHaveLength(3) // user, role (nested under user), permissions
    expect(buttons[0]).toBeDisabled() // user — blocked by its own nested 'role' branch
    expect(buttons[1]).not.toBeDisabled() // role — no nested branches of its own
    expect(buttons[2]).not.toBeDisabled() // permissions — no nested branches of its own
  })

  it('extracting a leaf nested branch unblocks extracting its parent branch', async () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    fireEvent.click(screen.getAllByRole('button', { name: /extract as resource/i })[1])
    await waitFor(() => expect(screen.getByText('→ RoleResource')).toBeInTheDocument())

    const buttons = screen.getAllByRole('button', { name: /extract as resource/i })
    expect(buttons).toHaveLength(2) // role no longer shows an Extract button once resolved
    expect(buttons[0]).not.toBeDisabled() // user — now unblocked
  })

  it('Leave opaque marks a branch skipped, and Undo restores it to pending', () => {
    seedResponse(NESTED_RESPONSE_BODY)
    renderDialog()

    fireEvent.click(screen.getAllByRole('button', { name: /leave opaque/i })[0])
    expect(screen.getByText('left opaque')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /undo/i }))
    expect(screen.queryByText('left opaque')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /extract as resource/i })).toHaveLength(3)
  })

  it('performs a full bottom-up nested extraction session and wires resource_id through to submission', async () => {
    const onClose = vi.fn()
    const batchBodies: Array<{ fields?: Array<{ name?: string; resource_id?: string | null }> }> = []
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
    fireEvent.click(screen.getAllByRole('button', { name: /extract as resource/i })[1])
    await waitFor(() => expect(screen.getByText('→ RoleResource')).toBeInTheDocument())

    // 'user' is now unblocked — extract it
    fireEvent.click(screen.getAllByRole('button', { name: /extract as resource/i })[0])
    await waitFor(() => expect(screen.getByText('→ UserResource')).toBeInTheDocument())

    // Leave 'permissions' opaque
    fireEvent.click(screen.getByRole('button', { name: /leave opaque/i }))

    fireEvent.click(screen.getByRole('button', { name: /^create resource$/i }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())

    const userBatch = batchBodies.find((b) => b.fields?.some((f) => f.name === 'role'))
    expect(userBatch?.fields?.find((f) => f.name === 'role')?.resource_id).toBe(mockCreatedResourceId)

    const rootBatch = batchBodies.find((b) => b.fields?.some((f) => f.name === 'user'))
    expect(rootBatch?.fields?.find((f) => f.name === 'user')?.resource_id).toBe(mockCreatedResourceId)
    expect(rootBatch?.fields?.some((f) => f.name === 'permissions')).toBe(false)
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
})
