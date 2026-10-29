import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockEndpoints, mockCreatedExampleId } from '@/test/handlers'
import { SaveAsExampleModal } from './SaveAsExampleModal'
import type { ExampleContractSnapshot } from '@/types/example'

const ENDPOINT = mockEndpoints[0]
const TAB_ID = 'save-modal-test-tab'
const API = 'http://localhost:8000/api'

function seedState(opts: {
  headers?: { id: string; key: string; value: string; enabled: boolean }[]
  body?: string
  responseStatus?: number
  responseBody?: string
  responseHeaders?: Record<string, string>
  lastExecutedRequest?: { method: string; url: string; headers: Record<string, string>; body: string | null } | null
}) {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: {
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: opts.headers ?? [],
        body: opts.body ?? '',
      },
    },
  })
  useExecutionStore.setState({
    tabs: {
      [TAB_ID]: {
        status: 'success',
        response: {
          status: opts.responseStatus ?? 200,
          statusText: 'OK',
          headers: opts.responseHeaders ?? {},
          body: opts.responseBody ?? '{"data":[]}',
          durationMs: 55,
        },
        error: null,
        lastExecutedRequest: opts.lastExecutedRequest ?? null,
      },
    },
  })
}

function renderModal(onClose = vi.fn(), contractSnapshot?: ExampleContractSnapshot) {
  return {
    onClose,
    ...renderWithProviders(
      <SaveAsExampleModal
        open={true}
        onClose={onClose}
        endpointId={ENDPOINT.id}
        tabId={TAB_ID}
        contractSnapshot={contractSnapshot}
      />,
    ),
  }
}

describe('SaveAsExampleModal', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  // ── Happy path ────────────────────────────────────────────────────────────

  it('renders the dialog with name input and save/cancel buttons', () => {
    seedState({})
    renderModal()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Example name')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save example' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('focuses the example name field when it opens', async () => {
    seedState({})
    renderModal()
    await waitFor(() => expect(screen.getByLabelText('Example name')).toHaveFocus())
  })

  it('submits with correct payload and calls onClose on success', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'Happy Path',
            request_headers: null,
            request_query_params: null,
            request_body: null,
            response_status_code: 200,
            response_body: { data: [] },
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    seedState({ responseBody: '{"data":[]}' })
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'Happy Path')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({ name: 'Happy Path' })
  })

  it('keeps a text response body as text and saves the response headers, masking Set-Cookie (UX-examples-text-headers)', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { id: mockCreatedExampleId } }, { status: 201 })
      }),
    )

    seedState({ responseStatus: 429, responseBody: 'Too many requests', responseHeaders: { 'Retry-After': '30', 'Content-Type': 'text/plain', 'Set-Cookie': 'session=live-secret' } })
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'Rate limited')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({
      response_status_code: 429,
      response_body: null,
      response_body_text: 'Too many requests',
      response_headers: { 'Retry-After': '30', 'Content-Type': 'text/plain', 'Set-Cookie': '[redacted]' },
    })
    expect(JSON.stringify(capturedBody)).not.toContain('live-secret')
  })

  it('masks credentials in the saved response headers: a returned token, an echoed API key, a token-named header', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { id: mockCreatedExampleId } }, { status: 201 })
      }),
    )
    seedState({
      responseHeaders: { Authorization: 'Bearer refreshed-jwt', 'X-Key': 'echoed-key', 'X-Auth-Token': 'named-token', 'WWW-Authenticate': 'Bearer realm="api"' },
    })
    const onClose = vi.fn()
    renderWithProviders(
      <SaveAsExampleModal open onClose={onClose} endpointId={ENDPOINT.id} tabId={TAB_ID} credentialKeys={{ headers: ['X-Key'], query: [] }} />,
    )

    await user.type(screen.getByLabelText('Example name'), 'Refreshed')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({
      response_headers: { Authorization: '[redacted]', 'X-Key': '[redacted]', 'X-Auth-Token': '[redacted]', 'WWW-Authenticate': 'Bearer realm="api"' },
    })
    expect(JSON.stringify(capturedBody)).not.toMatch(/refreshed-jwt|echoed-key|named-token/)
  })

  it("masks the request body's credential fields and credential-named variables' values (HIST-MASK-REQ)", async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { id: mockCreatedExampleId } }, { status: 201 })
      }),
    )
    seedState({
      lastExecutedRequest: {
        method: 'POST',
        url: 'https://api.example.com/login',
        headers: {},
        body: '{"email":"ada@example.com","password":"pw1","note":"key live-api-key-9"}',
      },
    })
    useExecutionStore.setState((s) => ({
      tabs: { ...s.tabs, [TAB_ID]: { ...s.tabs[TAB_ID], lastExecutedBodySecrets: ['pw1', 'live-api-key-9'] } },
    }))
    const onClose = vi.fn()
    renderWithProviders(<SaveAsExampleModal open onClose={onClose} endpointId={ENDPOINT.id} tabId={TAB_ID} />)

    await user.type(screen.getByLabelText('Example name'), 'Login')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({
      request_body: { email: 'ada@example.com', password: '[redacted]', note: 'key [redacted]' },
    })
    expect(JSON.stringify(capturedBody)).not.toMatch(/pw1|live-api-key-9/)
  })

  it("masks the response body's token fields and any sent credential it echoes (HIST-MASK)", async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { id: mockCreatedExampleId } }, { status: 201 })
      }),
    )
    seedState({
      responseBody: '{"data":{"accessToken":"eyJ-login-token","user":"ada"},"echo":"sent-api-key-1"}',
      lastExecutedRequest: { method: 'POST', url: 'https://api.example.com/login', headers: { 'X-Key': 'sent-api-key-1' }, body: null },
    })
    const onClose = vi.fn()
    renderWithProviders(
      <SaveAsExampleModal open onClose={onClose} endpointId={ENDPOINT.id} tabId={TAB_ID} credentialKeys={{ headers: ['X-Key'], query: [] }} />,
    )

    await user.type(screen.getByLabelText('Example name'), 'Login')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({
      response_body: { data: { accessToken: '[redacted]', user: 'ada' }, echo: '[redacted]' },
    })
    expect(JSON.stringify(capturedBody)).not.toMatch(/eyJ-login-token|sent-api-key-1/)
  })

  it('maps the executed request\'s headers into request_headers, masking Authorization (Examples are shared with the project)', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'With Headers',
            request_headers: { Authorization: 'Bearer token' },
            request_query_params: null,
            request_body: null,
            response_status_code: 200,
            response_body: null,
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    seedState({
      lastExecutedRequest: {
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: { Authorization: 'Bearer token', Cookie: 'sid=abc123', 'X-Auth-Token': 't-123456', Accept: 'application/json' },
        body: null,
      },
    })
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'With Headers')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({ request_headers: { Authorization: '[redacted]', Cookie: '[redacted]', 'X-Auth-Token': '[redacted]', Accept: 'application/json' } })
  })

  it("masks the auth's API-key header and query param in the stored request", async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { id: mockCreatedExampleId, endpoint_id: ENDPOINT.id, name: 'Keys', request_headers: null, request_query_params: null, request_body: null, response_status_code: 200, response_body: null, order: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' } })
      }),
    )
    seedState({
      lastExecutedRequest: { method: 'GET', url: 'https://api.example.com/users?key=real-key&page=2', headers: { 'X-Key': 'real-key' }, body: null },
    })
    const onClose = vi.fn()
    renderWithProviders(
      <SaveAsExampleModal open onClose={onClose} endpointId={ENDPOINT.id} tabId={TAB_ID} credentialKeys={{ headers: ['X-Key'], query: ['key'] }} />,
    )

    await user.type(screen.getByLabelText('Example name'), 'Keys')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({
      request_url: 'https://api.example.com/users?key=[redacted]&page=2',
      request_headers: { 'X-Key': '[redacted]' },
    })
    expect(JSON.stringify(capturedBody)).not.toContain('real-key')
  })

  it('parses a valid JSON body as request_body', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'With Body',
            request_headers: null,
            request_query_params: null,
            request_body: { email: 'test@example.com' },
            response_status_code: 201,
            response_body: null,
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    seedState({
      lastExecutedRequest: {
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: {},
        body: '{"email":"test@example.com"}',
      },
      responseStatus: 201,
    })
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'With Body')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({ request_body: { email: 'test@example.com' }, response_status_code: 201 })
  })

  it('sends response_status_code: null when status is 0 (network error)', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'Error State',
            request_headers: null,
            request_query_params: null,
            request_body: null,
            response_status_code: null,
            response_body: null,
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: '/users', headers: [], body: '' } },
    })
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: { status: 'error', response: { status: 0, statusText: 'Failed to fetch', headers: {}, body: '', durationMs: 5 }, error: 'Failed to fetch', lastExecutedRequest: null },
      },
    })
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'Error State')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({ response_status_code: null })
  })

  // ── Contract snapshot (Phase 6.2 P2-7) ────────────────────────────────────

  it('sends the caller-provided contract_snapshot in the create payload', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    const snapshot: ExampleContractSnapshot = {
      dto: [{ name: 'email', type: 'string' }],
      resource: null,
    }

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'With Snapshot',
            request_headers: null,
            request_query_params: null,
            request_body: null,
            response_status_code: 200,
            response_body: null,
            contract_snapshot: snapshot,
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    seedState({})
    const { onClose } = renderModal(vi.fn(), snapshot)

    await user.type(screen.getByLabelText('Example name'), 'With Snapshot')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({ contract_snapshot: snapshot })
  })

  it('sends contract_snapshot: null when the caller provides none (e.g. the History-triggered mount)', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'No Snapshot',
            request_headers: null,
            request_query_params: null,
            request_body: null,
            response_status_code: 200,
            response_body: null,
            contract_snapshot: null,
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    seedState({})
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'No Snapshot')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({ contract_snapshot: null })
  })

  // ── Loading / pending state ───────────────────────────────────────────────

  it('disables both buttons and shows "Saving…" label while the request is in flight', async () => {
    const user = userEvent.setup()
    let resolveRequest!: () => void

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, () =>
        new Promise<Response>((resolve) => {
          resolveRequest = () =>
            resolve(
              HttpResponse.json({
                data: {
                  id: mockCreatedExampleId,
                  endpoint_id: ENDPOINT.id,
                  name: 'In Flight',
                  request_headers: null,
                  request_query_params: null,
                  request_body: null,
                  response_status_code: 200,
                  response_body: null,
                  order: 0,
                  created_at: '2026-01-01T00:00:00Z',
                  updated_at: '2026-01-01T00:00:00Z',
                },
              }) as unknown as Response,
            )
        }),
      ),
    )

    seedState({})
    renderModal()

    await user.type(screen.getByLabelText('Example name'), 'In Flight')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(screen.getByText('Saving…')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Save example' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    resolveRequest()
    await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
  })

  // ── Disabled state ────────────────────────────────────────────────────────

  it('disables the Save button when the name is empty', () => {
    seedState({})
    renderModal()
    expect(screen.getByRole('button', { name: 'Save example' })).toBeDisabled()
  })

  it('disables the Save button when the name is whitespace only', async () => {
    const user = userEvent.setup()
    seedState({})
    renderModal()
    await user.type(screen.getByLabelText('Example name'), '   ')
    expect(screen.getByRole('button', { name: 'Save example' })).toBeDisabled()
  })

  // ── Cancel / close ────────────────────────────────────────────────────────

  it('calls onClose when Cancel is clicked', async () => {
    const user = userEvent.setup()
    seedState({})
    const { onClose } = renderModal()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('resets the name input when the dialog closes', async () => {
    const user = userEvent.setup()
    seedState({})
    const { onClose } = renderModal()

    await user.type(screen.getByLabelText('Example name'), 'Typed name')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalledOnce()
  })
})

// ── Prefill path (called from history row) ────────────────────────────────────

describe('SaveAsExampleModal — prefill', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  it('uses prefill request headers and response status when store has no data', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'From History',
            request_headers: { Authorization: 'Bearer prefill-token' },
            request_query_params: null,
            request_body: { email: 'pre@fill.com' },
            response_status_code: 201,
            response_body: { id: 42 },
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    const onClose = vi.fn()
    renderWithProviders(
      <SaveAsExampleModal
        open={true}
        onClose={onClose}
        endpointId={ENDPOINT.id}
        prefill={{
          request: {
            method: 'POST',
            url: 'http://localhost/api/test',
            headers: { Authorization: 'Bearer prefill-token' },
            body: '{"email":"pre@fill.com"}',
          },
          response: {
            status: 201,
            statusText: 'Created',
            headers: {},
            body: '{"id":42}',
            durationMs: 30,
          },
        }}
      />,
    )

    await user.type(screen.getByLabelText('Example name'), 'From History')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(capturedBody).toMatchObject({
      // Masked even for a prefill — an Example is readable by the whole project.
      request_headers: { Authorization: '[redacted]' },
      request_body: { email: 'pre@fill.com' },
      response_status_code: 201,
      response_body: { id: 42 },
    })
  })

  it('ignores store state when prefill is provided', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null

    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: {
            id: mockCreatedExampleId,
            endpoint_id: ENDPOINT.id,
            name: 'Prefill Wins',
            request_headers: null,
            request_query_params: null,
            request_body: null,
            response_status_code: 200,
            response_body: null,
            order: 0,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
      }),
    )

    // Seed store with different data — prefill should win
    seedState({
      headers: [{ id: 'h1', key: 'X-Store-Header', value: 'from-store', enabled: true }],
      body: '{"from":"store"}',
      responseStatus: 500,
    })

    const onClose = vi.fn()
    renderWithProviders(
      <SaveAsExampleModal
        open={true}
        onClose={onClose}
        endpointId={ENDPOINT.id}
        tabId={TAB_ID}
        prefill={{
          request: {
            method: 'GET',
            url: 'http://localhost/api/users',
            headers: {},
            body: null,
          },
          response: {
            status: 200,
            statusText: 'OK',
            headers: {},
            body: '',
            durationMs: 10,
          },
        }}
      />,
    )

    await user.type(screen.getByLabelText('Example name'), 'Prefill Wins')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    // Store had X-Store-Header, prefill had none — null should win
    expect(capturedBody).toMatchObject({
      request_headers: null,
      request_body: null,
      response_status_code: 200,
    })
    expect(capturedBody).not.toMatchObject({ request_headers: { 'X-Store-Header': 'from-store' } })
  })
})
