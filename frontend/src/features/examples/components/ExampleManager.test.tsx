import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playUndo } from '@/lib/sakuga/playUndo'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { dtoQueryKey } from '@/features/dtos/queries/useDTOQuery'
import { mockUser, mockExamples, mockEndpoints, mockResources, mockDTO, syncedProjectIntegrationsHandler } from '@/test/handlers'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import { ExampleManager } from './ExampleManager'

const API = 'http://localhost:8000/api'
const endpointId = mockEndpoints[0].id
const projectId = mockEndpoints[0].project_id

const tab = { type: 'endpoint' as const, id: endpointId, endpointId, projectId }

const lastRequest: ExecutionRequest = {
  method: 'POST',
  url: 'https://api.example.com/users',
  headers: { Authorization: 'Bearer secret-token', Accept: 'application/json' },
  body: '{"name":"Ada"}',
}
const lastResponse: ExecutionResponse = {
  status: 201,
  statusText: 'Created',
  headers: { 'Content-Type': 'application/json' },
  body: '{"id":"01Jsaved","name":"Ada"}',
  durationMs: 42,
}

/** Seed a tab's Send the way `useExecuteRequest` does: a response and its executed request. */
function seedLastResponse(tabId = endpointId, request: ExecutionRequest | null = lastRequest) {
  useExecutionStore.setState({
    tabs: {
      [tabId]: { status: 'success', response: lastResponse, error: null, lastExecutedRequest: request },
    },
  })
}

function renderManager() {
  return renderWithProviders(<ExampleManager tab={tab} />)
}

async function waitForExamples() {
  await waitFor(() => {
    expect(screen.getByText('Happy Path')).toBeInTheDocument()
  })
}

describe('ExampleManager', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      openTabs: [tab],
      activeTabId: endpointId,
      requestDrafts: {
        [endpointId]: { method: 'GET', url: '/users', headers: [], body: '' },
      },
      bodyModes: {},
      formRows: {},
      // A save finishing late in an earlier test of this worker can leave 'saved' behind.
      saveStatus: {},
    })
    useExecutionStore.setState({ tabs: {} })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ────────────────────────────────────────────────────────────

  it('shows skeleton loaders while fetching', () => {
    renderManager()
    const skeletons = screen.getAllByRole('status')
    expect(skeletons.length).toBeGreaterThan(0)
  })

  // ── Happy path ───────────────────────────────────────────────────────────────

  it('renders example names after fetching', async () => {
    renderManager()
    await waitForExamples()
    expect(screen.getByText('Happy Path')).toBeInTheDocument()
    expect(screen.getByText('Unauthenticated')).toBeInTheDocument()
  })

  it('shows response status code hints', async () => {
    renderManager()
    await waitForExamples()
    expect(screen.getByText('200')).toBeInTheDocument()
    expect(screen.getByText('401')).toBeInTheDocument()
  })

  it('shows the endpoint method on each row when the example has no method of its own', async () => {
    renderManager()
    await waitForExamples()
    expect(screen.getAllByText('GET')).toHaveLength(2)
  })

  it('shows a formatted timestamp on each row', async () => {
    renderManager()
    await waitForExamples()
    const timestamps = screen.getAllByText(/\w{3} \d{1,2}, \d{2}:\d{2}:\d{2}|^\d{2}:\d{2}:\d{2}$/)
    expect(timestamps.length).toBeGreaterThanOrEqual(2)
  })

  // ── Contract-drift-since-capture indicator (Phase 6.2 P2-7) ─────────────────

  it('shows no drift indicator by default (existing examples all have contract_snapshot: null)', async () => {
    renderManager()
    await waitForExamples()
    expect(screen.queryByTitle(/Contract has changed since this was captured/)).not.toBeInTheDocument()
  })

  it('shows a drift indicator when an example\'s captured DTO snapshot no longer matches the endpoint', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({
          data: [{
            ...mockExamples[0],
            name: 'Stale Example',
            contract_snapshot: { dto: [{ name: 'email', type: 'string' }], resource: null },
          }],
        }),
      ),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('Stale Example')).toBeInTheDocument())
    expect(screen.getByTitle(/Contract has changed since this was captured/)).toBeInTheDocument()
    expect(screen.getByTitle(/dto\.email \(removed\)/)).toBeInTheDocument()
  })

  it("shows a drift indicator when the endpoint's response shape has changed since capture (ADR 030)", async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], resource_id: mockResources[0].id, response_shape: 'list' }] }),
      ),
      http.get(`${API}/resources/:resourceId/fields`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/endpoints/:endpointId/response-fields`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({
          data: [{
            ...mockExamples[0],
            name: 'Single Example',
            contract_snapshot: { dto: null, resource: [], response: { shape: 'single', wrapped: true, extra: [] } },
          }],
        }),
      ),
    )
    renderManager()

    expect(await screen.findByTitle(/response shape \(Single object under data -> List under data\)/)).toBeInTheDocument()
  })

  // ── Empty state ──────────────────────────────────────────────────────────────

  it('shows "No examples" when the list is empty', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())
  })

  it('shows a "Add example" button whose tooltip explains it in the empty state', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Add example' })).toHaveAttribute('title', expect.stringMatching(/regression reference/i))
  })

  it('clicking the empty-state "Add example" button opens the create form', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Add example' }))

    expect(screen.getByRole('heading', { name: 'New Example' })).toBeInTheDocument()
  })

  it('offers Save last response in the empty state when the tab has a response', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
    )
    seedLastResponse()
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    expect(screen.getByRole('button', { name: 'Add example' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save last response' })).toHaveAttribute(
      'title',
      'Save the response this tab last received as an example',
    )
  })

  it('hides Save last response when the tab has no response', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    expect(screen.getByRole('button', { name: 'Add example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save last response' })).not.toBeInTheDocument()

    // The gate is live: a Send recorded in the same tab makes the empty state offer it.
    act(() => seedLastResponse())
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save last response' })).toBeInTheDocument(),
    )
  })

  it('hides Save last response on a tab with a response but no sent request', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
    )
    // An Example tab holds a seeded response with no request of its own.
    seedLastResponse(endpointId, null)
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    expect(screen.getByRole('button', { name: 'Add example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save last response' })).not.toBeInTheDocument()

    // The request half of the gate is live too: recording one reveals the button.
    act(() => seedLastResponse())
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save last response' })).toBeInTheDocument(),
    )
  })

  it('hides Save last response on a non-endpoint tab even when its tab id has a sent response', async () => {
    const historyTab = { type: 'history' as const, id: 'history-tab', endpointId, projectId }
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
    )
    seedLastResponse(historyTab.id)
    seedLastResponse(endpointId)
    const { unmount } = renderWithProviders(<ExampleManager tab={historyTab} />)
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    expect(screen.getByRole('button', { name: 'Add example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save last response' })).not.toBeInTheDocument()

    // The same store state on an endpoint tab does offer it — the type gate, not the data, hides it.
    unmount()
    renderManager()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save last response' })).toBeInTheDocument(),
    )
  })

  it('Save last response saves the last response as an example', async () => {
    const user = userEvent.setup()
    const capturedBodies: Record<string, unknown>[] = []
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { ...mockExamples[0], id: 'new-example', name: 'Last run' } }, { status: 201 })
      }),
    )
    seedLastResponse()
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Save last response' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Example name'), 'Last run')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(capturedBodies).toHaveLength(1))
    expect(capturedBodies[0]).toMatchObject({
      name: 'Last run',
      response_status_code: 201,
      response_body: { id: '01Jsaved', name: 'Ada' },
      request_url: 'https://api.example.com/users',
      request_headers: { Authorization: '[redacted]', Accept: 'application/json' },
    })
    expect(JSON.stringify(capturedBodies[0])).not.toContain('secret-token')
  })

  it('masks a query-param API key through the empty-state Save last response dialog', async () => {
    const user = userEvent.setup()
    const capturedBodies: Record<string, unknown>[] = []
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [{
            ...mockEndpoints[0],
            auth_type: 'api_key' as const,
            auth_config: { type: 'api_key' as const, keyLocation: 'query' as const, keyParamName: 'api_key' },
          }],
        }),
      ),
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { ...mockExamples[0], id: 'new-example', name: 'Key mask' } }, { status: 201 })
      }),
    )
    // A cURL import records the request without credential keys, so the modal falls back to
    // the endpoint's auth keys — the prop ExampleManager passes from `authInjectionKeys`.
    useExecutionStore.setState({
      tabs: {
        [endpointId]: {
          status: 'success',
          response: lastResponse,
          error: null,
          lastExecutedRequest: {
            method: 'GET',
            url: 'https://api.example.com/users?api_key=secret-query-key&page=2',
            headers: {},
            body: null,
          },
        },
      },
    })
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Save last response' }))
    await user.type(screen.getByLabelText('Example name'), 'Key mask')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(capturedBodies).toHaveLength(1))
    expect(capturedBodies[0].request_url).toBe('https://api.example.com/users?api_key=[redacted]&page=2')
    expect(JSON.stringify(capturedBodies[0])).not.toContain('secret-query-key')
  })

  it('sends the tab\'s contract snapshot through the empty-state Save last response dialog', async () => {
    const user = userEvent.setup()
    const capturedBodies: Record<string, unknown>[] = []
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, () => HttpResponse.json({ data: mockDTO })),
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { ...mockExamples[0], id: 'new-example', name: 'With contract' } }, { status: 201 })
      }),
    )
    seedLastResponse()
    const { queryClient } = renderManager()
    await waitFor(() =>
      expect(queryClient.getQueryData(dtoQueryKey(endpointId))).toBeDefined(),
    )
    await waitFor(() => expect(screen.getByText('No examples')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Save last response' }))
    await user.type(screen.getByLabelText('Example name'), 'With contract')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(capturedBodies).toHaveLength(1))
    expect(capturedBodies[0].contract_snapshot).toEqual({
      dto: [{ name: 'email', type: 'string' }, { name: 'role', type: 'enum' }],
      resource: null,
      response: null,
    })
  })

  it('does not offer Save last response once examples exist', async () => {
    let examples = mockExamples
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: examples })),
    )
    seedLastResponse()
    const { queryClient } = renderManager()
    await waitForExamples()

    expect(screen.queryByRole('button', { name: 'Save last response' })).not.toBeInTheDocument()

    // The button belongs to the empty state only: once the list empties it appears.
    examples = []
    await queryClient.invalidateQueries({ queryKey: ['examples', endpointId] })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save last response' })).toBeInTheDocument(),
    )
  })

  // ── Error state ──────────────────────────────────────────────────────────────

  it('shows error message when the fetch fails', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderManager()
    await waitFor(() =>
      expect(screen.getByText('Failed to load examples.')).toBeInTheDocument(),
    )
  })

  // ── Open in its own tab ──────────────────────────────────────────────────────

  it('opens the example in its own tab without touching the endpoint tab\'s draft', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()
    const endpointDraftBefore = useUIStore.getState().requestDrafts[endpointId]

    await user.click(screen.getByRole('button', { name: 'Open Happy Path' }))

    const exampleId = mockExamples[0].id
    const state = useUIStore.getState()
    expect(state.openTabs).toContainEqual({
      type: 'example',
      id: `example:${exampleId}`,
      endpointId,
      projectId,
      exampleId,
    })
    expect(state.activeTabId).toBe(`example:${exampleId}`)
    expect(state.requestDrafts[endpointId]).toBe(endpointDraftBefore)
    expect(state.saveStatus[endpointId]).toBeUndefined()
  })

  it('closes the example\'s tab when the example is deleted', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()
    await user.click(screen.getByRole('button', { name: 'Open Happy Path' }))
    const exampleTabIdValue = `example:${mockExamples[0].id}`
    expect(useUIStore.getState().openTabs.some((t) => t.id === exampleTabIdValue)).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Delete Happy Path' }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() =>
      expect(useUIStore.getState().openTabs.some((t) => t.id === exampleTabIdValue)).toBe(false),
    )
  })

  it('switches to an already-open example tab instead of opening a duplicate', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Open Happy Path' }))
    useUIStore.getState().setActiveTab(endpointId)
    await user.click(screen.getByRole('button', { name: 'Open Happy Path' }))

    const state = useUIStore.getState()
    expect(state.openTabs.filter((t) => t.type === 'example')).toHaveLength(1)
    expect(state.activeTabId).toBe(`example:${mockExamples[0].id}`)
  })

  // ── Response preview ─────────────────────────────────────────────────────────

  it('shows response preview when an example row is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByText('Happy Path'))

    await waitFor(() =>
      expect(screen.getByText('Response Preview')).toBeInTheDocument(),
    )
  })

  it('shows response body JSON in the preview panel', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByText('Happy Path'))

    await waitFor(() =>
      expect(screen.getByText('Response Preview')).toBeInTheDocument(),
    )
    expect(screen.getByText(/01J/)).toBeInTheDocument()
  })

  it('opens the saved response in the readable view, with the exact JSON one toggle away', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByText('Happy Path'))

    const toggle = await screen.findByRole('tablist', { name: 'Response body view' })
    expect(within(toggle).getByRole('tab', { name: 'Readable' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === '"id":')).toBeInTheDocument()

    await user.click(within(toggle).getByRole('tab', { name: 'JSON' }))
    expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
    expect(screen.getByText(/"id": "01J\.\.\."/)).toBeInTheDocument()
  })

  it('shows "No response body saved." for examples with null body', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({
          data: [{ ...mockExamples[0], response_body: null }],
        }),
      ),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('Happy Path')).toBeInTheDocument())

    await user.click(screen.getByText('Happy Path'))

    await waitFor(() =>
      expect(screen.getByText('No response body saved.')).toBeInTheDocument(),
    )
  })

  it('previews a text response body as written, with the saved response headers (UX-examples-text-headers)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({
          data: [{
            ...mockExamples[0],
            response_status_code: 429,
            response_body: null,
            response_body_text: 'Too many requests',
            response_headers: { 'Retry-After': '30' },
          }],
        }),
      ),
    )
    renderManager()
    await waitForExamples()

    await user.click(screen.getByText('Happy Path'))

    expect(await screen.findByText('Too many requests')).toBeInTheDocument()
    const headers = screen.getByRole('table', { name: 'Response headers' })
    expect(within(headers).getByText('Retry-After')).toBeInTheDocument()
    expect(within(headers).getByText('30')).toBeInTheDocument()
    expect(screen.queryByText('No response body saved.')).not.toBeInTheDocument()
  })

  it('collapses the preview when the same row is clicked again', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByText('Happy Path'))
    await waitFor(() => expect(screen.getByText('Response Preview')).toBeInTheDocument())

    await user.click(screen.getByText('Happy Path'))
    await waitFor(() =>
      expect(screen.queryByText('Response Preview')).not.toBeInTheDocument(),
    )
  })

  // ── Delete ───────────────────────────────────────────────────────────────────

  it('shows confirm / cancel buttons after clicking delete', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Delete Happy Path' }))

    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel delete' })).toBeInTheDocument()
  })

  it('dismisses confirm row when cancel is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Delete Happy Path' }))
    await user.click(screen.getByRole('button', { name: 'Cancel delete' }))

    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
  })

  it('shows a success toast with an Undo action that re-creates the deleted example (2026-08-20 UX audit P1-5 remainder)', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const postBodies: unknown[] = []
    server.use(
      http.post(`${API}/endpoints/${endpointId}/examples`, async ({ request }) => {
        postBodies.push(await request.json())
        return HttpResponse.json({ data: { ...mockExamples[0], id: 'recreated-id' } }, { status: 201 })
      }),
    )
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Delete Happy Path' }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        `Deleted "${mockExamples[0].name}"`,
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    const call = toastSuccessSpy.mock.calls.find(([msg]) => msg === `Deleted "${mockExamples[0].name}"`)
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    const pressed = { currentTarget: document.createElement('button') }
    action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => expect(postBodies).toHaveLength(1))
    expect(postBodies[0]).toMatchObject({ name: mockExamples[0].name })
    toastSuccessSpy.mockRestore()
  })

  // ── Create modal ─────────────────────────────────────────────────────────────

  it('opens the new example modal when the plus button is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'New example' }))
    expect(screen.getByText('New Example')).toBeInTheDocument()
  })

  // ── Edit modal ───────────────────────────────────────────────────────────────

  it('opens the edit modal pre-filled with example name when Edit is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: `Edit ${mockExamples[0].name}` }))
    expect(screen.getByText('Edit Example')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Happy Path')
  })

  // ── Cache reactivity ─────────────────────────────────────────────────────────

  it('reloads the list after a new example is created', async () => {
    const { queryClient } = renderManager()
    await waitForExamples()

    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({
          data: [
            ...mockExamples,
            {
              ...mockExamples[0],
              id: '01JRTEST000000EXMP0000003',
              name: 'Validation Error',
              order: 2,
            },
          ],
        }),
      ),
    )

    await queryClient.invalidateQueries({ queryKey: ['examples', endpointId] })

    await waitFor(() =>
      expect(screen.getByText('Validation Error')).toBeInTheDocument(),
    )
  })

  // ── Generated "From contract" examples (UX-sync-no-examples) ────────────────

  describe('generated examples', () => {
    const generated = {
      ...mockExamples[0],
      id: '01JRTEST000000EXMPGEN0001',
      name: 'From contract',
      request_method: 'GET',
      request_url: '/users',
      request_headers: null,
      response_body: { data: [{ id: 0, name: '' }] },
      generated: true,
      order: 0,
    }

    function useGeneratedExample(synced: boolean) {
      server.use(
        http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [...mockExamples, generated] })),
        http.get(`${API}/projects/:projectId/endpoints`, () =>
          HttpResponse.json({ data: [{ ...mockEndpoints[0], source: { key: 'GET /users', removed_at: null } }] })),
        ...(synced ? [syncedProjectIntegrationsHandler()] : []),
      )
    }

    it('lists it first, tagged Generated, with Open but no Edit or Delete on a synced endpoint', async () => {
      useGeneratedExample(true)
      const user = userEvent.setup()
      renderManager()
      await waitFor(() => expect(screen.getByText('From contract')).toBeInTheDocument())
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit From contract' })).not.toBeInTheDocument())

      const names = screen.getAllByText(/^(From contract|Happy Path|Unauthenticated)$/).map((el) => el.textContent)
      expect(names).toEqual(['From contract', 'Happy Path', 'Unauthenticated'])
      expect(screen.getByText('Generated')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Open From contract' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Delete From contract' })).not.toBeInTheDocument()
      // The team's own examples keep their actions.
      expect(screen.getByRole('button', { name: 'Edit Happy Path' })).toBeInTheDocument()

      await user.click(screen.getByText('From contract'))
      expect(screen.getByText('Generated from the contract, managed by sync.')).toBeInTheDocument()
    })

    it('is an ordinary example again once the project has no integration', async () => {
      useGeneratedExample(false)
      renderManager()
      await waitFor(() => expect(screen.getByText('From contract')).toBeInTheDocument())

      expect(screen.getByText('Generated')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Edit From contract' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Delete From contract' })).toBeInTheDocument()
    })
  })
})
