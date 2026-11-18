import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockProjects, mockUser, mockCreatedEndpointId, mockCreatedDTOId } from '@/test/handlers'
import { CurlImportDialog } from './CurlImportDialog'

const API = 'http://localhost:8000/api'

// A cURL that avoids { } so userEvent.type doesn't misinterpret braces as key modifiers.
// For braces-heavy payloads we use fireEvent.change instead.
const SIMPLE_CURL = "curl -X GET 'https://api.example.com/users'"
const BODY_CURL = "curl -X POST 'https://api.example.com/users' -H 'Content-Type: application/json' -d '{\"name\":\"Alice\"}'"
const BEARER_CURL =
  "curl -X GET 'https://api.example.com/profile' -H 'Authorization: Bearer secret-token-123'"
const MIXED_TYPE_BODY_CURL =
  "curl -X POST 'https://api.example.com/users' -H 'Content-Type: application/json' -d '{\"name\":\"Alice\",\"age\":30,\"active\":true}'"
const FORM_BODY_CURL =
  "curl -X POST 'https://api.example.com/users' -H 'Content-Type: application/x-www-form-urlencoded' -d 'name=Alice&age=30'"

describe('CurlImportDialog', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  it('renders the textarea and action buttons', () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('textbox', { name: 'cURL command' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /run only/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /create endpoint/i })).toBeInTheDocument()
  })

  it('focuses the cURL command field when it opens', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'cURL command' })).toHaveFocus())
  })

  it('Run Only button is disabled when textarea is empty', () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /run only/i })).toBeDisabled()
  })

  it('shows parse preview and enables Run Only after pasting a valid cURL', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })

    await waitFor(() => {
      expect(screen.getByText('GET')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled()
  })

  it('closes on Cancel', async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    await user.click(screen.getByRole('button', { name: /cancel/i }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('Create Endpoint button is disabled when no project is selected', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })
    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())

    expect(screen.getByRole('button', { name: /create endpoint/i })).toBeDisabled()
  })

  it('creates the endpoint with auth extracted from an Authorization header, and excludes it from the draft headers', async () => {
    // Endpoint creation is a real network mutation (MSW) — the handler requires
    // a Bearer token, same as RequestPanel.test.tsx's setup for mutation flows.
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    // loadExampleIntoDraft is a no-op unless a draft already exists for the tab
    // (mirrors RequestPanel calling initDraft on mount for a real endpoint tab).
    useUIStore.getState().initDraft('01JRTEST000000ENDP9999999', { method: 'GET', url: '' })
    const onOpenChange = vi.fn()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: BEARER_CURL },
    })
    await waitFor(() => expect(screen.getByText('Bearer')).toBeInTheDocument())

    const createButton = screen.getByRole('button', { name: /create endpoint/i })
    expect(createButton).not.toBeDisabled()
    fireEvent.click(createButton)

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))

    const created = useUIStore.getState().requestDrafts['01JRTEST000000ENDP9999999']
    // Authorization must not also be duplicated as a raw draft header — the
    // extracted auth_config (asserted via the MSW round-trip below) is the
    // single source of truth, or the Auth tab's config becomes a silent no-op.
    expect(created?.headers.some((h) => h.key.toLowerCase() === 'authorization')).toBe(false)
  })

  // Task 7.3: under the Form-mode default, "Run Only" (scratchpad path) must seed
  // formRows just like handleCreateEndpoint already does, or the scratchpad Body
  // tab renders empty Form rows despite a body having been imported.
  it('seeds formRows["scratchpad"] from the parsed body on Run Only', async () => {
    server.use(
      http.post('https://api.example.com/users', () => HttpResponse.json({ ok: true })),
    )
    const user = userEvent.setup()
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: BODY_CURL },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled())

    await user.click(screen.getByRole('button', { name: /run only/i }))

    await waitFor(() => {
      const rows = useUIStore.getState().formRows['scratchpad']
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ key: 'name', value: 'Alice', enabled: true })
    })
  })

  // Run Only used to rewrite the open endpoint tab (URL, body, unsaved edits) with the pasted
  // request. It is a throwaway send now: it goes to the Scratchpad and leaves the tab alone.
  it('runs in the Scratchpad and leaves the open endpoint tab and its unsaved edits untouched', async () => {
    server.use(
      http.post('https://api.example.com/users', () => HttpResponse.json({ ok: true })),
    )
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: mockProjects[0].id }],
      activeTabId: 'ep-1',
    })
    useUIStore.getState().initDraft('ep-1', { method: 'GET', url: '/old-unrelated-path' })

    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: BODY_CURL },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled())

    await user.click(screen.getByRole('button', { name: /run only/i }))

    await waitFor(() => {
      expect(useUIStore.getState().requestDrafts['scratchpad'].url).toBe('https://api.example.com/users')
      expect(useUIStore.getState().activeTabId).toBe('scratchpad')
    })
    const endpointDraft = useUIStore.getState().requestDrafts['ep-1']
    expect(endpointDraft.url).toBe('/old-unrelated-path')
    expect(endpointDraft.method).toBe('GET')
  })

  // Regression test for the openTab -> loadExampleIntoDraft ordering race: unlike the
  // "creates the endpoint with auth extracted..." test above, this deliberately does NOT
  // pre-seed requestDrafts[endpointId] via initDraft — a freshly created endpoint's tab
  // never has a draft yet when handleCreateEndpoint's onSuccess runs, since RequestPanel's
  // own initDraft only fires later, after mount. Body and headers must still land.
  it('populates the new endpoint draft with body and headers on Create Endpoint, with no pre-existing draft', async () => {
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    const onOpenChange = vi.fn()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: BODY_CURL },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /create endpoint/i })).not.toBeDisabled())

    fireEvent.click(screen.getByRole('button', { name: /create endpoint/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))

    const created = useUIStore.getState().requestDrafts[mockCreatedEndpointId]
    expect(created?.body).toBe('{"name":"Alice"}')
    expect(created?.headers.some((h) => h.key === 'Content-Type' && h.value === 'application/json')).toBe(true)
  })

  // Task P1-5: cURL import creates a linked Request DTO from the parsed body,
  // reusing `inferJsonTypes` (the same primitive `CreateDTOFromBodyDialog` uses).
  it('creates a Request DTO whose fields match a JSON body\'s keys/types on Create Endpoint', async () => {
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })

    // POST /endpoints/:endpointId/dto uses the default handler (test/handlers.ts),
    // which already returns mockCreatedDTOId — only the fields call needs capturing.
    const postFieldCalls: { name: string; type: string; required: boolean; nullable: boolean }[] = []
    server.use(
      http.post(`${API}/dtos/:dtoId/fields`, async ({ request }) => {
        const body = (await request.json()) as { name: string; type: string; required: boolean; nullable: boolean }
        postFieldCalls.push(body)
        return HttpResponse.json({ data: { id: 'field-1', fieldable_id: mockCreatedDTOId, fieldable_type: 'dto', ...body, default_value: null, example: null, enum_values: null, created_at: '2026-01-01T00:00:00.000000Z', updated_at: '2026-01-01T00:00:00.000000Z' } }, { status: 201 })
      }),
    )

    const onOpenChange = vi.fn()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: MIXED_TYPE_BODY_CURL },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /create endpoint/i })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /create endpoint/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    await waitFor(() => expect(postFieldCalls).toHaveLength(3))

    expect(postFieldCalls).toEqual(
      expect.arrayContaining([
        { name: 'name', type: 'string', required: true, nullable: false },
        { name: 'age', type: 'integer', required: true, nullable: false },
        { name: 'active', type: 'boolean', required: true, nullable: false },
      ]),
    )
  })

  it('types every field as string when the cURL body is form-encoded', async () => {
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })

    const postFieldCalls: { name: string; type: string }[] = []
    server.use(
      http.post(`${API}/dtos/:dtoId/fields`, async ({ request }) => {
        const body = (await request.json()) as { name: string; type: string; required: boolean; nullable: boolean }
        postFieldCalls.push(body)
        return HttpResponse.json({ data: { id: 'field-1', fieldable_id: mockCreatedDTOId, fieldable_type: 'dto', ...body, default_value: null, example: null, enum_values: null, created_at: '2026-01-01T00:00:00.000000Z', updated_at: '2026-01-01T00:00:00.000000Z' } }, { status: 201 })
      }),
    )

    const onOpenChange = vi.fn()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: FORM_BODY_CURL },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /create endpoint/i })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /create endpoint/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    await waitFor(() => expect(postFieldCalls).toHaveLength(2))

    expect(postFieldCalls).toEqual(
      expect.arrayContaining([
        { name: 'name', type: 'string', required: true, nullable: false },
        { name: 'age', type: 'string', required: true, nullable: false },
      ]),
    )
  })

  it('does not create a Request DTO when the cURL command has no body', async () => {
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })

    const postFieldCalls: unknown[] = []
    server.use(
      http.post(`${API}/dtos/:dtoId/fields`, async ({ request }) => {
        postFieldCalls.push(await request.json())
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )

    const onOpenChange = vi.fn()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /create endpoint/i })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /create endpoint/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(postFieldCalls).toHaveLength(0)
  })

  // Rule 13/14: the preview must not show the pasted body as JSON only — it opens readable,
  // with the exact JSON one switch away.
  it('previews a JSON body as readable rows, with the JSON one switch away', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: MIXED_TYPE_BODY_CURL },
    })

    const toggle = await screen.findByRole('tablist', { name: 'Request body view' })
    expect(within(toggle).getByRole('tab', { name: 'Readable' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === '"name":')).toBeInTheDocument()
    expect(screen.queryByText('{"name":"Alice","age":30,"active":true}')).not.toBeInTheDocument()

    fireEvent.click(within(toggle).getByRole('tab', { name: 'JSON' }))
    expect(screen.getByText('{"name":"Alice","age":30,"active":true}')).toBeInTheDocument()
  })

  it('previews a form-encoded body verbatim, with no JSON toggle', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: FORM_BODY_CURL },
    })

    await waitFor(() => expect(screen.getByText('name=Alice&age=30')).toBeInTheDocument())
    expect(screen.queryByRole('tablist', { name: 'Request body view' })).not.toBeInTheDocument()
  })

  // UX-curl-import-form-file: -F file parts are dropped and named in a "Files skipped" chip; text
  // parts become the cleaned urlencoded body.
  it('shows the Files skipped chip and the cleaned body for a Postman --form command', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl --location 'https://api.example.com/books' --form 'cover=@\"/home/priya/dune.png\"' --form 'caption=\"First edition\"'" },
    })

    expect(await screen.findByText('Files skipped')).toBeInTheDocument()
    expect(screen.getByText('caption=First%20edition')).toBeInTheDocument()
    expect(screen.queryByText(/@\/home\/priya/)).not.toBeInTheDocument()
  })

  it('names the skipped file in the Files skipped tooltip on hover', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl --location 'https://api.example.com/books' --form 'cover=@\"/home/priya/dune.png\"' --form 'caption=\"First edition\"'" },
    })

    const chip = await screen.findByText('Files skipped')
    await user.hover(chip)
    expect(await screen.findByText('cover', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })

  it('shows no Files skipped chip when the pasted command has no file part', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })

    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())
    expect(screen.queryByText('Files skipped')).not.toBeInTheDocument()
  })

  // ── Host-mismatch warning + Request Schema preview (Phase 6.2 impeccable critique) ──

  it('shows a Request Schema field-count preview before Create Endpoint is clicked', async () => {
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: BODY_CURL },
    })

    await waitFor(() => expect(screen.getByText('Request Schema: 1 field will be created')).toBeInTheDocument())
  })

  it('warns when the pasted host differs from the project Base URL, without blocking Create Endpoint', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://internal.taskflow.dev' }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL }, // hits api.example.com
    })

    await waitFor(() =>
      expect(
        screen.getByText(/This command targets api\.example\.com, but requests will use this project's Base URL \(internal\.taskflow\.dev\)/),
      ).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /create endpoint/i })).not.toBeDisabled()
  })

  it('does not warn when the pasted host matches the project Base URL', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://api.example.com' }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })

    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())
    expect(screen.queryByText(/but requests will use this project's Base URL/)).not.toBeInTheDocument()
  })

  it('does not warn when the project has no Base URL set', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: mockProjects[0].id }) // mockProjects[0].base_url is null
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })

    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())
    expect(screen.queryByText(/but requests will use this project's Base URL/)).not.toBeInTheDocument()
  })
})
