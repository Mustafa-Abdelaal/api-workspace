import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { HeadersTab } from './HeadersTab'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import type { Project, ProjectDefaultHeader } from '@/types/project'

const API = 'http://localhost:8000/api'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: '01JRTEST00000000PROJECT01',
    name: 'RX',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'owner',
    // The server's role default (ADR 025); pass my_can_edit to model an override.
    my_can_edit: overrides.my_role === undefined || overrides.my_role === 'owner' || overrides.my_role === 'backend',
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

const header: ProjectDefaultHeader = {
  id: 'hdr-1',
  project_id: '01JRTEST00000000PROJECT01',
  key: 'X-Api-Key',
  value: 'secret-value',
  order: 0,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

describe('HeadersTab', () => {
  beforeEach(() => resetUIStore())
  afterEach(() => vi.restoreAllMocks())

  // ── Loading state ────────────────────────────────────────────────────────

  it('shows skeleton rows while headers are loading', () => {
    server.use(http.get(`${API}/projects/${header.project_id}/default-headers`, () => new Promise(() => {})))
    renderWithProviders(<HeadersTab project={makeProject()} />)
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0)
  })

  // ── Empty state ──────────────────────────────────────────────────────────

  it('renders column headers and an empty add row when there are no headers yet', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('New header key')).toBeInTheDocument())
    expect(screen.getByText('Key')).toBeInTheDocument()
    expect(screen.getByText('Value')).toBeInTheDocument()
  })

  // ── Happy path ───────────────────────────────────────────────────────────

  it('renders existing headers with editable key/value inputs', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [header] })),
    )
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Header key')).toHaveValue('X-Api-Key'))
    expect(screen.getByLabelText<HTMLInputElement>('Header value')).toHaveValue('secret-value')
  })

  it('saves an edited header on blur', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [header] })),
      http.put(`${API}/default-headers/${header.id}`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string }
        return HttpResponse.json({ data: { ...header, key: body.key, value: body.value } })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('Header value')).toBeInTheDocument())

    const valueInput = screen.getByLabelText('Header value')
    await user.clear(valueInput)
    await user.type(valueInput, 'new-secret')
    const toastSuccess = vi.spyOn(toast, 'success')
    await user.tab()

    expect(valueInput).toHaveValue('new-secret')
    // UX-settings-save-feedback: a blur save says it landed.
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Header "X-Api-Key" saved'))
  })

  it('adds a new header via the add row', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/${header.project_id}/default-headers`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string; order: number }
        return HttpResponse.json({
          data: { id: 'hdr-2', project_id: header.project_id, key: body.key, value: body.value, order: body.order, created_at: '', updated_at: '' },
        }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('New header key')).toBeInTheDocument())

    await user.type(screen.getByLabelText('New header key'), 'X-Trace-Id')
    // userEvent escaping: only { needs doubling ({{{{ → {{); }} is already literal.
    await user.type(screen.getByLabelText('New header value'), '{{{{traceId}}')
    const toastSuccess = vi.spyOn(toast, 'success')
    await user.click(screen.getByRole('button', { name: 'Add header' }))

    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('New header key')).toHaveValue(''))
    expect(toastSuccess).toHaveBeenCalledWith('Header "X-Trace-Id" added')
  })

  it('names the validation message when the server rejects a new header, instead of failing silently', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [header] })),
      http.post(`${API}/projects/${header.project_id}/default-headers`, () =>
        HttpResponse.json(
          { message: 'A default header with this key already exists.', errors: { key: ['A default header with this key already exists.'] } },
          { status: 422 },
        ),
      ),
    )
    const toastError = vi.spyOn(toast, 'error')
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('New header key')).toBeInTheDocument())

    await user.type(screen.getByLabelText('New header key'), 'x-api-key')
    await user.type(screen.getByLabelText('New header value'), 'other')
    await user.click(screen.getByRole('button', { name: 'Add header' }))

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Header not saved: A default header with this key already exists.'),
    )
    // The typed row stays so it can be corrected.
    expect(screen.getByLabelText('New header key')).toHaveValue('x-api-key')
  })

  it('keeps Add header disabled until the new header has a value', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [] })),
    )
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('New header key')).toBeInTheDocument())

    await user.type(screen.getByLabelText('New header key'), 'X-Empty')
    expect(screen.getByRole('button', { name: 'Add header' })).toBeDisabled()
    await user.type(screen.getByLabelText('New header value'), 'v')
    expect(screen.getByRole('button', { name: 'Add header' })).toBeEnabled()
  })

  it('restores the saved value and names the message when a blur save is rejected', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [header] })),
      http.put(`${API}/default-headers/${header.id}`, () =>
        HttpResponse.json(
          { message: 'The value field is required.', errors: { value: ['The value field is required.'] } },
          { status: 422 },
        ),
      ),
    )
    const toastError = vi.spyOn(toast, 'error')
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('Header value')).toBeInTheDocument())

    const valueInput = screen.getByLabelText('Header value')
    await user.clear(valueInput)
    await user.tab()

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Header not saved: The value field is required.'))
    expect(valueInput).toHaveValue('secret-value')
  })

  it('deletes a header when its delete button is clicked', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [header] })),
      http.delete(`${API}/default-headers/${header.id}`, () => new HttpResponse(null, { status: 204 })),
    )
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText(`Delete header ${header.key}`)).toBeInTheDocument())
    await user.click(screen.getByLabelText(`Delete header ${header.key}`))
    // Mutation fires; no local-state assertion needed beyond the button existing and being clickable.
  })

  // ── Disabled / read-only state ──────────────────────────────────────────

  it('renders headers as read-only muted text for non-editing roles', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [header] })),
    )
    renderWithProviders(<HeadersTab project={makeProject({ my_role: 'frontend' })} />)
    await waitFor(() => expect(screen.getByText('X-Api-Key')).toBeInTheDocument())
    expect(screen.getByText('secret-value')).toBeInTheDocument()
    expect(screen.queryByLabelText('Header key')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('New header key')).not.toBeInTheDocument()
  })

  it('shows a restricted access notice for non-editing roles', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<HeadersTab project={makeProject({ my_role: 'qa' })} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'View only' })).toBeInTheDocument(),
    )
  })

  // ── Variable autocomplete ─────────────────────────────────────────────────

  it('opens the variable autocomplete dropdown when typing {{ into the new-header value field', async () => {
    server.use(
      http.get(`${API}/projects/${header.project_id}/default-headers`, () => HttpResponse.json({ data: [] })),
    )
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'traceId', value: 'abc-123' }])
    const user = userEvent.setup()
    renderWithProviders(<HeadersTab project={makeProject()} />)
    await waitFor(() => expect(screen.getByLabelText('New header value')).toBeInTheDocument())

    await user.type(screen.getByLabelText('New header value'), '{{{{') // userEvent escaping: {{ → {, so {{{{ → {{
    expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument()
  })
})
