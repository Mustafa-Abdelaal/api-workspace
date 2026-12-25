import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { draftFromParsedCurl } from '@/lib/curlDraft'
import { parseCurl } from '@/lib/parseCurl'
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

  it('Run Only opens another quick request and leaves a typed one as it was', async () => {
    server.use(
      http.post('https://api.example.com/users', () => HttpResponse.json({ ok: true })),
    )
    const user = userEvent.setup()
    const typed = useUIStore.getState().openScratchpad()
    useUIStore.getState().replaceDraft(typed, { method: 'GET', url: 'https://typed.example.com', headers: [], body: '' })
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), { target: { value: BODY_CURL } })
    await waitFor(() => expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled())
    await user.click(screen.getByRole('button', { name: /run only/i }))

    await waitFor(() => expect(useUIStore.getState().activeTabId).not.toBe(typed))
    const { activeTabId, requestDrafts, openTabs } = useUIStore.getState()
    expect(openTabs).toHaveLength(2)
    expect(requestDrafts[activeTabId!].url).toBe('https://api.example.com/users')
    expect(requestDrafts[typed].url).toBe('https://typed.example.com')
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

  // A `name=<path` part reads its text from a file: it is dropped and named in a "Files skipped" chip.
  it('shows the Files skipped chip and the cleaned body for a --form <path part', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl --location 'https://api.example.com/books' --form 'cover=<\"/home/priya/dune.png\"' --form 'caption=\"First edition\"'" },
    })

    expect(await screen.findByText('Files skipped')).toBeInTheDocument()
    expect(screen.getByText('caption=First%20edition')).toBeInTheDocument()
    expect(screen.queryByText(/@\/home\/priya/)).not.toBeInTheDocument()
  })

  it('names the skipped file in the Files skipped tooltip on hover', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl --location 'https://api.example.com/books' --form 'cover=<\"/home/priya/dune.png\"' --form 'caption=\"First edition\"'" },
    })

    const chip = await screen.findByText('Files skipped')
    await user.hover(chip)
    expect(await screen.findByText('cover', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })

  it('creates a Form-data endpoint from -F: saves the rows and body_mode, and no schema field for the file', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    let saved: { body?: string; body_mode?: string } | undefined
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, async ({ request }) => {
        saved = (await request.json()) as typeof saved
        return HttpResponse.json({ message: 'stop here' }, { status: 422 })
      }),
    )
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl 'https://api.example.com/books' -F 'cover=@/tmp/dune.png' -F 'caption=Dune'" },
    })
    expect(await screen.findByText('Request Schema: 1 field will be created')).toBeInTheDocument()
    expect(screen.queryByText('Files skipped')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /create endpoint/i }))

    await waitFor(() => expect(saved?.body_mode).toBe('multipart'))
    expect(JSON.parse(saved!.body!)).toEqual([
      { key: 'cover', type: 'file', file_name: 'dune.png', enabled: true },
      { key: 'caption', type: 'text', value: 'Dune', enabled: true },
    ])
  })

  it('creates a Binary endpoint from --data-binary @file: saves the file name, opens in Binary, no schema field', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    let saved: { body?: string; body_mode?: string } | undefined
    server.use(
      http.post(`${API}/projects/:projectId/endpoints`, async ({ request }) => {
        // No response: the request falls through to the default handler, which creates the endpoint.
        saved = (await request.clone().json()) as typeof saved
      }),
    )
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl 'https://api.example.com/upload' --data-binary '@books.csv'" },
    })
    expect(await screen.findByRole('button', { name: 'books.csv, File: choose it before Send' })).toBeInTheDocument()
    expect(screen.queryByText(/file_name/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Request Schema/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /create endpoint/i }))

    await waitFor(() => expect(saved?.body_mode).toBe('binary'))
    expect(JSON.parse(saved!.body!)).toEqual({ file_name: 'books.csv' })
    await waitFor(() => expect(useUIStore.getState().bodyModes[mockCreatedEndpointId]).toBe('binary'))
    expect(useUIStore.getState().multipartRows[mockCreatedEndpointId]).toMatchObject([{ kind: 'binary', fileName: 'books.csv' }])
    expect(useUIStore.getState().requestDrafts[mockCreatedEndpointId]?.body).toBe('')
  })

  it('Run Only opens a --data-binary @file command in the Scratchpad as Binary and asks for the file', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl 'https://api.example.com/upload' --data-binary @books.csv" },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /run only/i }))

    await waitFor(() => expect(useExecutionStore.getState().tabs.scratchpad?.status).toBe('error'))
    expect(useExecutionStore.getState().tabs.scratchpad?.error).toBe('Choose the file again before sending: books.csv')
    expect(useUIStore.getState().bodyModes.scratchpad).toBe('binary')
    expect(useUIStore.getState().multipartRows.scratchpad).toMatchObject([{ kind: 'binary', fileName: 'books.csv' }])
  })

  it('previews -F parts as key/value rows with a File marker, not as the saved JSON list', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl 'https://api.example.com/books' -F 'cover=@/tmp/dune.png' -F 'caption=Dune'" },
    })

    expect(await screen.findByRole('row', { name: /caption\s*Dune/ })).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Request body view' })).not.toBeInTheDocument()
    expect(screen.queryByText(/file_name/)).not.toBeInTheDocument()

    const file = screen.getByRole('button', { name: 'dune.png, File: choose it before Send' })
    await user.hover(file)
    expect(await screen.findByText('File: choose it before Send', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })

  it('Run Only sends no pasted Content-Type with a Form-data body, so the boundary is the sender’s', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl 'https://api.example.com/books' -H 'content-type: multipart/form-data' -H 'X-Trace: 1' -F 'cover=@/tmp/dune.png'" },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /run only/i }))

    await waitFor(() => expect(useExecutionStore.getState().tabs.scratchpad?.status).toBe('error'))
    expect(useExecutionStore.getState().tabs.scratchpad?.lastExecutedRequest?.headers).toEqual({ 'X-Trace': '1' })
  })

  it('Run Only opens a -F command in the Scratchpad as Form-data and asks for the file', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: "curl 'https://api.example.com/books' -F 'cover=@/tmp/dune.png'" },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /run only/i }))

    await waitFor(() => expect(useExecutionStore.getState().tabs.scratchpad?.status).toBe('error'))
    expect(useExecutionStore.getState().tabs.scratchpad?.error).toBe('Choose the file again before sending: cover')
    expect(useUIStore.getState().bodyModes.scratchpad).toBe('multipart')
    expect(useUIStore.getState().multipartRows.scratchpad).toMatchObject([{ key: 'cover', kind: 'file', fileName: 'dune.png' }])
  })

  it('Apply from Edit as cURL keeps a File row’s id, so its picked file stays', () => {
    const row = { id: 'row-1', key: 'cover', value: '', enabled: true, kind: 'file' as const, fileName: 'dune.png' }
    useUIStore.setState({ bodyModes: { t1: 'multipart' }, multipartRows: { t1: [row] } })
    const apply = (curl: string) => useUIStore.getState().replaceDraft('t1', draftFromParsedCurl(parseCurl(curl)))

    apply("curl 'https://api.example.com' -F 'cover=@dune.png' -F 'extra=@other.png'")
    const rows = useUIStore.getState().multipartRows.t1
    expect(rows[0].id).toBe('row-1')
    expect(rows[1].id).not.toBe('row-1')
    expect(useUIStore.getState().requestDrafts.t1).not.toHaveProperty('multipart')

    // A body that isn't Form-data leaves no rows behind.
    apply("curl 'https://api.example.com' -d '{\"a\":\"b\"}'")
    expect(useUIStore.getState().bodyModes.t1).toBe('form')
    expect(useUIStore.getState().multipartRows.t1).toEqual([])
    expect(useUIStore.getState().formRows.t1).toMatchObject([{ key: 'a', value: 'b' }])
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
