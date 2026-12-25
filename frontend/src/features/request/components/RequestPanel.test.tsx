import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, loadUIStoreForUser, clearSessionOnLogout } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects, mockExamples, mockResources, setMockGlobalVariables, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { fieldListForEndpointQueryKey } from '@/features/fields/queries/useFieldList'
import { globalVariableQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { projectIntegrationsQueryKey } from '@/features/projects/queries/useProjectIntegrations'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { RequestPanel } from './RequestPanel'
import type { WorkspaceTab } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0] // GET /users — auth_type: 'bearer', description: 'List all users'
const ep2 = mockEndpoints[1] // POST /users — auth_type: 'none', description: null

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

/**
 * Waits for the endpoint data to load and the draft to initialise.
 * The MethodSelector combobox only renders after endpoint data arrives and
 * initDraft has been called, making it a reliable load sentinel for all
 * endpoint types — including those with no description or auth badge.
 */
async function waitForEndpointLoaded() {
  await screen.findByRole('combobox', { name: 'HTTP method' })
}

describe('RequestPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ──────────────────────────────────────────────────────────

  it('shows "Loading endpoint…" before the endpoint list arrives', () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    expect(screen.getByText('Loading endpoint…')).toBeInTheDocument()
  })

  // ── Draft initialisation from endpoint data ─────────────────────────────────
  // (The description + save-status row that used to live here moved to
  // WorkspacePage's view-mode tab row — see WorkspacePage.test.tsx's "Run view header"
  // describe block for its tests, 2026-09-14 layout pass.)

  it('initializes the URL bar input with the endpoint path after data loads', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    // initDraft populates the URL bar with the endpoint path
    expect(screen.getByDisplayValue('/users')).toBeInTheDocument()
  })

  it("tells the proxy to wait as long as the saved endpoint says on Send", async () => {
    // Tests default `window.electronAPI` to a stub, which sends direct; `test/setup.ts` puts it back.
    delete (window as { electronAPI?: unknown }).electronAPI
    let sent: { timeout_seconds?: number } | undefined
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...ep1, path: 'https://api.example.com/users', auth_type: 'none', wait_seconds: 90 }] }),
      ),
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(sent).toBeDefined())
    expect(sent!.timeout_seconds).toBe(90)
  })

  // ── Example tabs ───────────────────────────────────────────────────────────

  it("seeds an Example tab from the example and never marks it as unsaved endpoint changes", async () => {
    const example = mockExamples[0] // request_headers: { Authorization: 'Bearer token' }
    const exampleTab: WorkspaceTab = {
      type: 'example',
      id: `example:${example.id}`,
      endpointId: ep1.id,
      projectId,
      exampleId: example.id,
    }
    renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()

    const state = useUIStore.getState()
    const draft = state.requestDrafts[exampleTab.id]
    expect(draft.url).toBe('/users')
    expect(draft.headers.map((h) => [h.key, h.value])).toEqual([['Authorization', 'Bearer token']])
    // The example's differing headers are not diffed against the endpoint.
    expect(state.saveStatus[exampleTab.id]).toBeUndefined()
    expect(state.draftChanges[exampleTab.id]).toBeUndefined()
    // The endpoint's own tab draft is untouched.
    expect(state.requestDrafts[ep1.id]).toBeUndefined()
  })

  it('shows the response an Example was saved with when its tab opens, with no Send', async () => {
    const example = { ...mockExamples[0], response_status_code: 201, response_headers: { 'content-type': 'application/json' }, response_body: { id: 7, name: 'Ada' } }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()

    expect(await screen.findByLabelText('Response status code')).toHaveTextContent('201')
    expect(screen.queryByText('No response yet')).not.toBeInTheDocument()
    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(useExecutionStore.getState().tabs[exampleTab.id]?.lastExecutedRequest ?? null).toBeNull()
  })

  it('swaps the saved response when the example is edited, and leaves the tab\'s own response alone once it has sent', async () => {
    let example = { ...mockExamples[0], response_status_code: 200, updated_at: '2026-09-01T00:00:00Z' }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()
    expect(await screen.findByLabelText('Response status code')).toHaveTextContent('200')

    example = { ...example, response_status_code: 404, updated_at: '2026-09-02T00:00:00Z' }
    await queryClient.invalidateQueries()
    await waitFor(() => expect(screen.getByLabelText('Response status code')).toHaveTextContent('404'))

    // Once the tab has sent, the saved response is no longer put back over its own.
    act(() => {
      useExecutionStore.getState().setLastExecutedRequest(exampleTab.id, { method: 'GET', url: 'http://x.test/users', headers: {}, body: null })
      useExecutionStore.getState().setSuccess(exampleTab.id, { status: 500, statusText: 'Boom', headers: {}, body: '', durationMs: 5 })
    })
    example = { ...example, response_status_code: 201, updated_at: '2026-09-03T00:00:00Z' }
    await queryClient.invalidateQueries()
    await waitFor(() => expect(screen.getByLabelText('Response status code')).toHaveTextContent('500'))
  })

  it('shows no time, and no save actions, for a saved response; a Send brings both back', async () => {
    const example = { ...mockExamples[0], response_status_code: 200, response_body: { id: 7, name: 'Ada' } }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()
    expect(await screen.findByLabelText('Response status code')).toHaveTextContent('Saved')

    expect(screen.queryByLabelText('Response time')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save as example' })).not.toBeInTheDocument()
    expect(screen.queryByText('Save this response shape as your contract?')).not.toBeInTheDocument()

    act(() => {
      useExecutionStore.getState().setLastExecutedRequest(exampleTab.id, { method: 'GET', url: 'http://x.test/users', headers: {}, body: null })
      useExecutionStore.getState().setSuccess(exampleTab.id, { status: 200, statusText: 'OK', headers: {}, body: '{"id":1}', durationMs: 5 })
    })
    expect(await screen.findByLabelText('Response time')).toHaveTextContent('5 ms')
    expect(screen.getByRole('button', { name: 'Save as example' })).toBeInTheDocument()
  })

  it('does not put the saved response back over an error raised before a request went out', async () => {
    let example = { ...mockExamples[0], response_status_code: 200, updated_at: '2026-09-01T00:00:00Z' }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()
    expect(await screen.findByLabelText('Response status code')).toHaveTextContent('200')

    act(() => { useExecutionStore.getState().setError(exampleTab.id, 'OAuth 2.0 token request failed') })
    example = { ...example, response_status_code: 404, updated_at: '2026-09-02T00:00:00Z' }
    await queryClient.invalidateQueries()
    await act(async () => {})
    expect(screen.getAllByText(/OAuth 2.0 token request failed/).length).toBeGreaterThan(0)
    expect(useExecutionStore.getState().tabs[exampleTab.id]?.status).toBe('error')
    expect(screen.queryByLabelText('Response status code')).not.toBeInTheDocument()
  })

  it('shows no response for an Example saved without one, and keeps the tab\'s own response once it has sent', async () => {
    const bare = { ...mockExamples[0], response_status_code: null, response_body: null, response_body_text: null }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [bare] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${bare.id}`, endpointId: ep1.id, projectId, exampleId: bare.id }
    renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()

    expect(await screen.findByText('No response yet')).toBeInTheDocument()
    expect(useExecutionStore.getState().tabs[exampleTab.id]?.response ?? null).toBeNull()
  })

  it("opens a masked Example header from the endpoint's rows, leaves out what auth and project defaults add, and keeps [redacted] for the rest (UX-request-header-masking-gap)", async () => {
    // ep1 is a bearer endpoint, so Authorization is the auth's; X-Tenant-Key is a project default.
    const example = {
      ...mockExamples[0],
      request_headers: { Authorization: '[redacted]', 'X-Tenant-Key': '[redacted]', Cookie: '[redacted]', Accept: 'application/json' },
    }
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })),
      http.get(`${API}/projects/:projectId/default-headers`, () => HttpResponse.json({
        data: [{ id: 'dh1', project_id: projectId, key: 'X-Tenant-Key', value: '{{tenantKey}}', order: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }],
      })),
    )
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()

    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[exampleTab.id].headers.map((h) => [h.key, h.value])).toEqual([
        ['Cookie', '[redacted]'],
        ['Accept', 'application/json'],
      ]),
    )
  })

  it("seeds an Example tab's method, query and body rows even when the endpoint never saved a body mode", async () => {
    // ep2 (POST /users) has body_mode: null — Send reads Form rows, so the seed must pin a mode.
    const example = { ...mockExamples[0], request_method: 'POST', request_body: { email: 'a@b.com', password: 'secret' }, request_query_params: { page: '2' } }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep2.id, projectId, exampleId: example.id }
    renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()

    const state = useUIStore.getState()
    expect(state.requestDrafts[exampleTab.id].method).toBe('POST')
    expect(state.requestDrafts[exampleTab.id].url).toBe('/users?page=2')
    expect(state.bodyModes[exampleTab.id]).toBe('form')
    expect(state.formRows[exampleTab.id].map((r) => [r.key, r.value])).toEqual([
      ['email', 'a@b.com'],
      ['password', 'secret'],
    ])
  })

  it('reseeds an open Example tab when the example itself is edited', async () => {
    let example = { ...mockExamples[0], request_headers: { 'X-Version': 'one' }, updated_at: '2026-09-01T00:00:00Z' }
    server.use(http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [example] })))
    const exampleTab: WorkspaceTab = { type: 'example', id: `example:${example.id}`, endpointId: ep1.id, projectId, exampleId: example.id }
    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={exampleTab} />)
    await waitForEndpointLoaded()
    expect(useUIStore.getState().requestDrafts[exampleTab.id].headers.map((h) => h.value)).toEqual(['one'])

    example = { ...example, request_headers: { 'X-Version': 'two' }, updated_at: '2026-09-02T00:00:00Z' }
    await queryClient.invalidateQueries()

    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[exampleTab.id].headers.map((h) => h.value)).toEqual(['two']),
    )
  })

  it("masks the endpoint's API-key credential when a sent request is saved as an Example", async () => {
    const user = userEvent.setup()
    const apiKeyEndpoint = { ...ep1, auth_type: 'api_key' as const, auth_config: { type: 'api_key' as const, keyHeader: 'X-Key', keyVariable: 'apiKey' } }
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [apiKeyEndpoint, ...mockEndpoints.slice(1)] })),
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], id: '01NEWEXAMPLE0000000000000A' } }, { status: 201 })
      }),
    )
    useExecutionStore.setState({
      tabs: {
        [ep1.id]: {
          status: 'success',
          response: { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 5 },
          error: null,
          lastExecutedRequest: { method: 'GET', url: 'https://api.example.com/users', headers: { 'X-Key': 'real-key' }, body: null },
        },
      },
    })
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: 'Save as example' }))
    await user.type(screen.getByLabelText('Example name'), 'Keyed')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect(capturedBody).toMatchObject({ request_headers: { 'X-Key': '[redacted]' } })
    expect(JSON.stringify(capturedBody)).not.toContain('real-key')
  })

  describe("captures the endpoint's response shape in a saved Example's contract snapshot (ADR 030)", () => {
    async function saveExample(endpoint: typeof ep1): Promise<Record<string, unknown>> {
      const user = userEvent.setup()
      let capturedBody: Record<string, unknown> | null = null
      server.use(
        http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint, ...mockEndpoints.slice(1)] })),
        http.get(`${API}/endpoints/:endpointId/response-fields`, ({ params }) =>
          HttpResponse.json({
            data: [{
              id: 'extra-message', fieldable_id: params.endpointId, fieldable_type: 'endpoint', name: 'message', type: 'string',
              required: true, nullable: false, default_value: null, example: null, description: null, enum_values: null,
              resource_id: null, created_at: '', updated_at: '',
            }],
          }),
        ),
        http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
          capturedBody = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({ data: { ...mockExamples[0], id: '01NEWEXAMPLE0000000000000B' } }, { status: 201 })
        }),
      )
      useExecutionStore.setState({
        tabs: {
          [ep1.id]: {
            status: 'success',
            response: { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 5 },
            error: null,
            lastExecutedRequest: { method: 'GET', url: 'https://api.example.com/users', headers: {}, body: null },
          },
        },
      })
      const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      if (endpoint.resource_id) {
        await waitFor(() => expect(queryClient.getQueryData(fieldListForEndpointQueryKey(ep1.id))).toBeDefined())
      }

      await user.click(screen.getByRole('button', { name: 'Save as example' }))
      await user.type(screen.getByLabelText('Example name'), 'Shaped')
      await user.click(screen.getByRole('button', { name: 'Save example' }))
      await waitFor(() => expect(capturedBody).not.toBeNull())
      return capturedBody!
    }

    it('records the shape, the under-data flag and the extra fields when a Resource is linked', async () => {
      const body = await saveExample({ ...ep1, resource_id: mockResources[0].id, response_shape: 'list', response_wrapped: false })
      expect(body).toMatchObject({
        contract_snapshot: { response: { shape: 'list', wrapped: false, extra: [{ name: 'message', type: 'string' }] } },
      })
    })

    it('sends a null response half when no Resource is linked', async () => {
      const body = await saveExample({ ...ep1, resource_id: null })
      expect(body).toMatchObject({ contract_snapshot: { resource: null, response: null } })
    })
  })

  it('offers Get new token next to a 401 for an Authorization Code endpoint, which signs you in again', async () => {
    const user = userEvent.setup()
    const authCodeEndpoint = {
      ...ep1,
      auth_type: 'oauth2' as const,
      auth_config: {
        type: 'oauth2' as const,
        grant_type: 'authorization_code' as const,
        auth_url: 'https://auth.example.com/authorize',
        token_url: 'https://auth.example.com/token',
        client_id: 'app',
      },
    }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [authCodeEndpoint, ...mockEndpoints.slice(1)] })),
      http.post('https://auth.example.com/token', () => HttpResponse.json({ access_token: 'fresh' })),
    )
    const signIn = vi.fn(async (authUrl: string) => ({
      state: new URL(authUrl).searchParams.get('state'), code: 'c', error: null, error_description: null,
    }))
    window.electronAPI!.oauth2Authorize = signIn
    useExecutionStore.setState({
      tabs: {
        [ep1.id]: {
          status: 'success',
          response: { status: 401, statusText: 'Unauthorized', headers: {}, body: '{}', durationMs: 5 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(await screen.findByRole('button', { name: 'Get new token' }))

    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1))
  })

  it('offers no Get new token next to a 401 for other auth types', async () => {
    useExecutionStore.setState({
      tabs: {
        [ep1.id]: {
          status: 'success',
          response: { status: 401, statusText: 'Unauthorized', headers: {}, body: '{}', durationMs: 5 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('button', { name: 'Save as example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Get new token' })).not.toBeInTheDocument()
  })

  // ── Method selector ────────────────────────────────────────────────────────

  it('renders the endpoint method in the method selector after load', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getAllByText('GET').length).toBeGreaterThanOrEqual(1)
  })

  // ── Draft initialisation ───────────────────────────────────────────────────

  it('initialises the request draft with the endpoint method and path after load', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[ep1.id]).toBeDefined(),
    )
    const draft = useUIStore.getState().requestDrafts[ep1.id]
    expect(draft.method).toBe('GET')
    expect(draft.url).toBe('/users')
  })

  it('preserves an existing draft when the component remounts (idempotent initDraft)', async () => {
    // Pre-seed a modified draft to simulate a returning tab
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: {
          method: 'POST',
          url: 'https://custom.io/override',
          headers: [],
          body: '{"preseeded":true}',
        },
      },
    })

    const { rerender } = renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // Remount the panel (e.g. switching tabs and back)
    rerender(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // The pre-seeded draft must NOT have been reset
    const draft = useUIStore.getState().requestDrafts[ep1.id]
    expect(draft.method).toBe('POST')
    expect(draft.url).toBe('https://custom.io/override')
    expect(draft.body).toBe('{"preseeded":true}')
  })

  // ── Sub-tab navigation ─────────────────────────────────────────────────────

  it('renders a tablist with Headers and Body tabs', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    const tablist = screen.getByRole('tablist', { name: 'Request sections' })
    expect(tablist).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Headers' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Body' })).toBeInTheDocument()
  })

  // ── Opening sub-tab (2026-10-05 UX audit UX-request-default-subtab) ──────

  it('opens a GET endpoint on the Params tab', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'false')
  })

  it('opens a POST endpoint on the Body tab', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    expect(useUIStore.getState().activeSubTab[ep2.id]).toBe('body')
  })

  it('keeps the picked sub-tab when the tab is reopened in the same session', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('tab', { name: 'Headers' }))
    unmount()

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
  })

  it('does not move off the current sub-tab when the method changes', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')

    act(() => useUIStore.getState().setDraftMethod(ep1.id, 'POST'))

    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps Body enabled and selected when the method changes to GET, which opens on Params otherwise', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')

    act(() => useUIStore.getState().setDraftMethod(ep2.id, 'GET'))
    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Some servers ignore a GET body')).toBeInTheDocument()

    act(() => useUIStore.getState().setDraftMethod(ep2.id, 'POST'))
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByLabelText(/Some servers ignore/)).not.toBeInTheDocument()
  })

  it('enables the Body tab for GET endpoints and says some servers ignore a GET body', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
    await user.click(screen.getByRole('tab', { name: 'Body' }))
    expect(await screen.findByLabelText('Some servers ignore a GET body')).toBeInTheDocument()
  })

  it('enables the Body tab when the draft method is POST', async () => {
    // Pre-seed a POST draft so the Body tab reflects the current draft method
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
  })

  it('switches to the Body sub-tab when Body is clicked', async () => {
    const user = userEvent.setup()

    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
      // Raw mode forced explicitly — this test checks the sub-tab switch, not
      // which body input mode is the default (Task 7.3: default is now 'form').
      bodyModes: { [ep2.id]: 'raw' },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    // Activate Body tab
    await user.click(screen.getByRole('tab', { name: 'Body' }))
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    // Body textarea should now be visible
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
  })

  it("shows the draft's JSON body readably in the cURL preview", async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '{"full_name":"Ada","address":{"city":"Cairo"}}' },
      },
      bodyModes: { [ep2.id]: 'raw' },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Show preview' }))

    const section = await screen.findByRole('region', { name: 'Request body, readable' })
    expect(section).toHaveTextContent('Full name')
    expect(section).toHaveTextContent('Cairo')
  })

  it('switches back to the Headers tab from Body', async () => {
    const user = userEvent.setup()

    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Body' }))
    await user.click(screen.getByRole('tab', { name: 'Headers' }))

    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Add Header' })).toBeInTheDocument()
  })

  // ── Params survive a sub-tab switch before saving (2026-08-30) ──────────────
  //
  // ParamsEditor unmounts when the user switches to another sub-tab. A disabled
  // (unchecked) param row never appears in the URL bar's querystring, so it can only
  // survive that unmount via the store's queryParamDrafts shadow copy — if that copy
  // weren't kept in sync, this row would silently revert to the last-saved value.

  it('keeps an unsaved, disabled query param row after switching away from Params and back', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Params' }))
    await user.click(screen.getByRole('button', { name: 'Add Parameter' }))
    await user.type(screen.getByRole('textbox', { name: 'Parameter key' }), 'debug')
    await user.click(screen.getByRole('checkbox', { name: 'Enable parameter' }))
    expect(screen.getByRole('checkbox', { name: 'Enable parameter' })).not.toBeChecked()

    await user.click(screen.getByRole('tab', { name: 'Headers' }))
    await user.click(screen.getByRole('tab', { name: 'Params' }))

    expect(screen.getByRole('textbox', { name: 'Parameter key' })).toHaveValue('debug')
    expect(screen.getByRole('checkbox', { name: 'Enable parameter' })).not.toBeChecked()
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved')
  })

  // ── MethodSelector → Body tab reactivity ─────────────────────────────────
  //
  // This is the critical local-state transition: changing the draft method from
  // GET → POST via the MethodSelector must enable the Body tab without any page
  // reload or explicit re-render. If `showBody` were computed from a stale
  // snapshot of the draft method rather than a live store subscription, this
  // test would fail — the Body tab would remain disabled after the selection.

  it('enables the Body tab after the draft method is changed to POST via the MethodSelector', async () => {
    const user = userEvent.setup()

    // ep1 is GET — the draft initialises to GET, which opens on Params (a GET body is optional)
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')

    // Open the MethodSelector combobox and choose POST
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    // The store must reflect the new method
    expect(useUIStore.getState().requestDrafts[ep1.id].method).toBe('POST')

    // The Body tab must now be enabled — showBody = BODY_METHODS.has('POST') = true
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled(),
    )
  })

  // ── Shared save status reporting (2026-08-20 UX audit P2-2) ─────────────────
  //
  // Method/path used to save only via Cmd+S with a manual dirty dot; it now debounce-
  // autosaves like Params/Headers/Auth and reports into the same shared saveStatus
  // store. (SaveStatusIndicator itself now renders in WorkspacePage's view-mode tab
  // row, not here — see WorkspacePage.test.tsx's "Run view header" describe block —
  // but the store write this triggers is still RequestPanel's own responsibility.)

  it('reports unsaved to the shared save-status store after changing the method', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // saveStatus is now derived from a draft-vs-saved diff (endpointDraftDiff.ts) and
    // is written explicitly as 'saved' once the draft settles after load, rather than
    // staying implicitly undefined until the first edit.
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))
  })

  // ── Malformed persisted headers/params don't crash the tab (found live-testing) ──
  //
  // Nothing on the backend rejects a header/query-param row with a null key or value
  // (UpdateEndpointRequest only checked `headers`/`query_params` are arrays, not each
  // item's shape) — and this component used to spread such a row straight into the
  // draft unchanged. `interpolate()` then threw on the null value the moment this tab
  // opened (`Cannot read properties of null (reading 'replace')`), crashing the whole
  // workspace via WorkspaceErrorBoundary.

  it('sanitizes a null header/query-param key or value from the endpoint instead of crashing', async () => {
    const malformedEndpoint = {
      ...ep1,
      headers: [{ key: null, value: null, enabled: true }],
      query_params: [{ key: null, value: null, enabled: true }],
    }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [malformedEndpoint] })),
    )

    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    const draft = useUIStore.getState().requestDrafts[ep1.id]
    expect(draft?.headers[0]).toMatchObject({ key: '', value: '', enabled: true })
    expect(useUIStore.getState().queryParamDrafts[ep1.id]?.[0]).toMatchObject({ key: '', value: '', enabled: true })
  })

  // ── Reconciling an open tab with an external update (2026-08-31) ────────────
  //
  // Project Settings' "remove string from all endpoints" bulk action (or any other
  // update made outside this tab) used to leave an already-open tab silently showing
  // stale data — the tab's draft only ever got seeded once, on first open, and never
  // again, no matter how the endpoint list refetched underneath it.

  it('picks up an externally-updated header once the endpoint list refetches, when the tab has no unsaved edits', async () => {
    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // Sanity check: the tab starts with ep1's original (empty) headers.
    expect(useUIStore.getState().requestDrafts[ep1.id]?.headers).toEqual([])

    const externallyUpdatedEndpoint = {
      ...ep1,
      headers: [{ key: 'X-Tenant-Id', value: 'acme', enabled: true }],
      updated_at: '2026-01-02T00:00:00.000000Z',
    }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [externallyUpdatedEndpoint] })),
    )
    await queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })

    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[ep1.id]?.headers).toEqual([
        expect.objectContaining({ key: 'X-Tenant-Id', value: 'acme' }),
      ]),
    )
  })

  it('does not overwrite an unsaved edit when the endpoint changes elsewhere', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // Make a local, unsaved edit to the URL.
    const urlInput = screen.getByRole('combobox', { name: 'Request URL' })
    await user.type(urlInput, '/mine')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))

    const externallyUpdatedEndpoint = { ...ep1, path: '/theirs', updated_at: '2026-01-02T00:00:00.000000Z' }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [externallyUpdatedEndpoint] })),
    )
    await queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })

    // Give the refetch a moment to land, then confirm the local edit survived.
    await waitFor(() => expect(queryClient.getQueryData(endpointListQueryKey(projectId))).toEqual([externallyUpdatedEndpoint]))
    expect(useUIStore.getState().requestDrafts[ep1.id]?.url).toBe('/users/mine')
  })

  it('keeps a draft restored after signing back in, with its unsaved dot, when the tab mounts', async () => {
    // An unsaved edit is saved per person, then comes back at the next sign-in (UX-restore-tabs-after-reload).
    loadUIStoreForUser(mockUser.id)
    useUIStore.getState().openTab(tab(ep1))
    useUIStore.setState((s) => ({
      requestDrafts: { ...s.requestDrafts, [ep1.id]: { method: 'GET', url: '/users/restored', headers: [], body: '' } },
      saveStatus: { ...s.saveStatus, [ep1.id]: 'unsaved' },
    }))
    clearSessionOnLogout()
    loadUIStoreForUser(mockUser.id)

    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    expect(screen.getByDisplayValue('/users/restored')).toBeInTheDocument()
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved')
  })

  // ── Manual save replaces autosave (2026-08-30) ──────────────────────────────

  it('does not send a PATCH request on its own after an edit — only a manual Save does', async () => {
    let patchCount = 0
    server.use(
      http.patch(`${API}/endpoints/:id`, () => {
        patchCount++
        return HttpResponse.json({ data: { ...ep1, method: 'POST' } })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))

    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))
    // Long enough to have caught the old 500ms debounce, had one still fired.
    await new Promise((r) => setTimeout(r, 700))
    expect(patchCount).toBe(0)
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved')
  })

  // (The Save button itself now renders in WorkspacePage's view-mode tab row, not
  // here — see WorkspacePage.test.tsx's "Run view header" describe block for the
  // "shows a Save button once there are unsaved changes, and persists on click" case.
  // Ctrl+S below still exercises RequestPanel's own keyboard handler directly.)

  it('persists unsaved changes via Ctrl+S', async () => {
    let patchedBody: Record<string, unknown> | null = null
    // A real backend's list endpoint reflects a PATCH immediately — the async
    // invalidate-then-refetch `useUpdateEndpoint` fires alongside its synchronous
    // cache patch (see useEndpointMutations.ts) would otherwise land on this static
    // fixture and revert `endpoint.method` back to 'GET', re-tripping the dirty diff.
    let currentEndpoint = ep1
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchedBody = (await request.json()) as Record<string, unknown>
        currentEndpoint = { ...ep1, method: 'POST' }
        return HttpResponse.json({ data: currentEndpoint })
      }),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))

    await user.keyboard('{Control>}s{/Control}')

    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))
    expect(patchedBody).not.toBeNull()
    expect(patchedBody!.method).toBe('POST')
  })

  // ADR 034 / PR 16096 review: saved extraction rules seed the tab, an edit to them is unsaved,
  // and Save sends them only when they changed.
  it('seeds saved extraction rules without an unsaved dot, and saves them only when they change', async () => {
    const bodies: Record<string, unknown>[] = []
    // The order MySQL's JSON column hands the keys back in.
    const asStored = (rules: { json_path: string; variable_key: string; scope: 'env' | 'project' | 'global' }[]) =>
      rules.map(({ json_path, variable_key, scope }) => ({ scope, json_path, variable_key }))
    let currentEndpoint = { ...ep1, chain_rules: asStored([{ json_path: '$.data.token', variable_key: 'token', scope: 'env' }]) }
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        bodies.push(body)
        const { chain_rules: rules, ...rest } = body as { chain_rules?: Parameters<typeof asStored>[0] }
        currentEndpoint = { ...currentEndpoint, ...rest, ...(rules ? { chain_rules: asStored(rules) } : {}) }
        return HttpResponse.json({ data: currentEndpoint })
      }),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await waitFor(() => expect(useUIStore.getState().chainRules[ep1.id]).toMatchObject([{ jsonPath: '$.data.token', variableKey: 'token', scope: 'env' }]))
    expect(useUIStore.getState().saveStatus[ep1.id]).not.toBe('unsaved')

    act(() => useUIStore.getState().addChainRuleFromTemplate(ep1.id, { jsonPath: '$.data.user.id', variableKey: 'user_id', scope: 'global' }))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))
    expect(bodies[0].chain_rules).toEqual([
      { json_path: '$.data.token', variable_key: 'token', scope: 'env' },
      { json_path: '$.data.user.id', variable_key: 'user_id', scope: 'global' },
    ])

    // An edit to anything else leaves the rules out of the request.
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(bodies).toHaveLength(2))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))
    expect(bodies[1]).not.toHaveProperty('chain_rules')
  })

  it('Ctrl+S saves nothing for a member who cannot edit the project (UX-readonly-save-offered)', async () => {
    let patched = false
    server.use(
      http.patch(`${API}/endpoints/:id`, () => {
        patched = true
        return HttpResponse.json({ data: ep1 })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit={false} tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))
    // The edit lands in the draft ...
    expect(useUIStore.getState().requestDrafts[ep1.id]?.method).toBe('POST')
    // ... but for a viewer the shared status stays 'saved': nothing about the tab is "unsaved",
    // so Ctrl+S correctly saves nothing.
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved')

    await user.keyboard('{Control>}s{/Control}')
    await new Promise((r) => setTimeout(r, 50))

    expect(patched).toBe(false)
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved')
  })

  // ── Body persistence (2026-08-31) ───────────────────────────────────────────
  //
  // The `endpoints` table had no `body` column at all until now — a typed-in request
  // body lived only in the ephemeral per-tab draft, so it silently reverted to empty
  // DTO-seeded field keys the moment the tab was closed and reopened.

  it("seeds the Body tab's form rows from the endpoint's persisted body on load, without visiting Body first", async () => {
    const endpointWithBody = { ...ep2, body: '{"name":"Ada","role":"admin"}', body_mode: 'form' as const }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpointWithBody] })),
    )

    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Body' }))

    expect(screen.getByDisplayValue('name')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ada')).toBeInTheDocument()
    expect(screen.getByDisplayValue('role')).toBeInTheDocument()
    expect(screen.getByDisplayValue('admin')).toBeInTheDocument()
  })

  it('opens a JSON body saved as Raw (an older import or sync) in Form, without marking the tab unsaved', async () => {
    // Four-space indentation, as PHP's JSON_PRETTY_PRINT stored it — Form re-writes it with two.
    const endpointWithBody = { ...ep2, body: '{\n    "email": "dispatcher@example.com",\n    "password": ""\n}', body_mode: 'raw' as const }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpointWithBody] })),
    )

    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Body' }))

    expect(within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Fields' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByDisplayValue('email')).toBeInTheDocument()
    expect(screen.getByDisplayValue('dispatcher@example.com')).toBeInTheDocument()
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('saved'))
  })

  it('opens a compact JSON body saved in Form mode without marking the tab unsaved', async () => {
    const endpointWithBody = { ...ep2, body: '{"email":"dispatcher@example.com","password":""}', body_mode: 'form' as const }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpointWithBody] })),
    )

    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Body' }))

    expect(within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Fields' })).toHaveAttribute('aria-selected', 'true')
    const emailInput = screen.getByDisplayValue('dispatcher@example.com')
    expect(emailInput).toBeInTheDocument()
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('saved'))

    // Edit the email value
    await user.clear(emailInput)
    await user.type(emailInput, 'new@example.com')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('unsaved'))
  })

  it('keeps a tab switched to Raw saved once it is saved from Raw', async () => {
    // Compact JSON: switching to Raw writes the rows back pretty-printed, a real change to save.
    const endpointWithBody = { ...ep2, body: '{"email":"dispatcher@example.com"}', body_mode: 'raw' as const }
    let currentEndpoint = endpointWithBody
    let patchedBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchedBody = (await request.json()) as Record<string, unknown>
        currentEndpoint = { ...endpointWithBody, ...patchedBody, updated_at: '2026-10-07T00:00:00.000000Z' } as typeof endpointWithBody
        return HttpResponse.json({ data: currentEndpoint })
      }),
    )

    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    await user.click(screen.getByRole('tab', { name: 'Body' }))
    await user.click(within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Raw' }))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('unsaved'))

    await user.keyboard('{Control>}s{/Control}')

    await waitFor(() => expect(patchedBody).not.toBeNull())
    expect(patchedBody!.body_mode).toBe('raw')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('saved'))
  })

  it('does not wipe an existing persisted body when saving from another sub-tab', async () => {
    // Body is stored pretty-printed (serializeFormRowsToJson's own format) — matching
    // that here means a re-save that doesn't touch Body recomputes an identical string
    // from the seeded rows, rather than looking like a body change purely from format.
    const endpointWithBody = { ...ep2, body: JSON.stringify({ name: 'Ada' }, null, 2), body_mode: 'form' as const }
    let currentEndpoint = endpointWithBody
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
    )
    let patchedBody: Record<string, unknown> | null = null
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchedBody = (await request.json()) as Record<string, unknown>
        currentEndpoint = { ...endpointWithBody, path: '/users/updated' }
        return HttpResponse.json({ data: currentEndpoint })
      }),
    )

    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    // Edit the URL (Headers/Params sub-tab is the default) — never visit Body.
    const urlInput = screen.getByRole('combobox', { name: 'Request URL' })
    await user.type(urlInput, '/updated')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('unsaved'))

    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('saved'))

    expect(patchedBody).not.toBeNull()
    expect(JSON.parse(patchedBody!.body as string)).toEqual({ name: 'Ada' })
    expect(patchedBody!.body_mode).toBe('form')
  })

  it('persists edited Form-mode rows as the endpoint body on Save', async () => {
    let patchedBody: Record<string, unknown> | null = null
    let currentEndpoint = ep2
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patchedBody = (await request.json()) as Record<string, unknown>
        // Echo the submitted fields back, like a real backend would — a response
        // that silently diverges from what was submitted should (correctly) leave
        // the tab looking unsaved, per the draft-vs-saved diff in endpointDraftDiff.ts.
        currentEndpoint = { ...ep2, ...patchedBody } as typeof ep2
        return HttpResponse.json({ data: currentEndpoint })
      }),
      // A real backend's list endpoint reflects a PATCH immediately — the async
      // invalidate-then-refetch `useUpdateEndpoint` fires alongside its synchronous
      // cache patch would otherwise land on this static fixture and revert the body,
      // re-tripping the dirty diff (see the matching Ctrl+S test above).
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
    )

    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Body' }))
    await user.click(screen.getByRole('button', { name: 'Add Row' }))
    const keyInputs = screen.getAllByRole('combobox', { name: 'Row key' })
    const valueInputs = screen.getAllByRole('combobox', { name: 'Row value' })
    await user.type(keyInputs[keyInputs.length - 1], 'email')
    await user.type(valueInputs[valueInputs.length - 1], 'ada@example.com')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('unsaved'))

    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('saved'))

    expect(patchedBody).not.toBeNull()
    expect(JSON.parse(patchedBody!.body as string)).toMatchObject({ email: 'ada@example.com' })
    expect(patchedBody!.body_mode).toBe('form')
  })

  it('keeps the Body tab enabled after changing the method back to GET', async () => {
    const user = userEvent.setup()

    // Start with POST so the Body tab is enabled
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()

    // Change to GET via the MethodSelector
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const getOption = await screen.findByRole('option', { name: 'GET' })
    await user.click(getOption)

    // A GET can carry a body too, so the Body tab stays enabled
    await waitFor(() => expect(useUIStore.getState().requestDrafts[ep2.id].method).toBe('GET'))
    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
  })

  // ── Store cleanup on tab close ────────────────────────────────────────────

  it('preserves the draft but clears execution state when the tab is closed', async () => {
    // Add the tab to openTabs — closeTab returns early when the id is not in the list
    useUIStore.setState({
      openTabs: [tab(ep1)],
      activeTabId: ep1.id,
    })
    // Simulate an in-flight execution state
    useExecutionStore.setState({ tabs: { [ep1.id]: { status: 'loading', response: null, error: null, lastExecutedRequest: null } } })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)

    // Wait for the draft to be initialized by the useEffect
    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[ep1.id]).toBeDefined(),
    )
    act(() => useUIStore.getState().setDraftMethod(ep1.id, 'POST'))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))

    useUIStore.getState().closeTab(ep1.id)

    // 2026-08-20 UX audit P1-2 — an unsaved draft survives closing the tab so it can be
    // restored if the same endpoint is reopened; only execution/response state clears.
    expect(useUIStore.getState().requestDrafts[ep1.id]?.method).toBe('POST')
    expect(useExecutionStore.getState().tabs[ep1.id]).toBeUndefined()
  })

  it('reseeds a tab with nothing unsaved from the endpoint when it is reopened', async () => {
    useUIStore.setState({ openTabs: [tab(ep1)], activeTabId: ep1.id })
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))

    useUIStore.getState().closeTab(ep1.id)

    expect(useUIStore.getState().requestDrafts[ep1.id]).toBeUndefined()
    expect(useExecutionStore.getState().tabs[ep1.id]).toBeUndefined()
  })

  // ── Response section ───────────────────────────────────────────────────────

  it('shows the idle response placeholder before any request is sent', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByText('No response yet')).toBeInTheDocument()
    const response = document.querySelector('[data-focus-area="response"]')
    expect(response).not.toBeNull()
    expect((response as HTMLElement).tabIndex).toBe(-1)
  })

  it('shows the response status after Send is clicked', async () => {
    const user = userEvent.setup()

    server.use(
      http.get('https://example.com/live-test', () =>
        HttpResponse.json({ ok: true }),
      ),
    )

    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: {
          method: 'GET',
          url: 'https://example.com/live-test',
          headers: [],
          body: '',
        },
      },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'),
    )
  })

  // ── MSW handler override ────────────────────────────────────────────────────

  it('sends the request to the URL in the draft, not the endpoint path', async () => {
    const user = userEvent.setup()

    // Override endpoint handler to return a custom path
    server.use(
      http.get(`${API}/projects/:id/endpoints`, () =>
        HttpResponse.json({ data: [{ ...ep1, path: '/scoped' }] }),
      ),
    )

    // Draft URL points to a different host
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: {
          method: 'GET',
          url: 'https://example.com/different',
          headers: [],
          body: '',
        },
      },
    })

    server.use(
      http.get('https://example.com/different', () =>
        HttpResponse.json({ sent: true }),
      ),
    )

    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'),
    )
  })

  it('sends with the Auth tab’s unsaved auth, not the saved one', async () => {
    const user = userEvent.setup()
    let authorization: string | null = 'not sent'
    server.use(
      http.get('https://example.com/auth-check', ({ request }) => {
        authorization = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true })
      }),
    )
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'GET', url: 'https://example.com/auth-check', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />) // saved auth_type: 'none'
    await waitForEndpointLoaded()

    await user.click(within(screen.getByRole('tablist', { name: 'Request sections' })).getByRole('tab', { name: 'Auth' }))
    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    await user.type(screen.getByRole('combobox', { name: 'Bearer token' }), 'draft-token')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(authorization).toBe('Bearer draft-token'))
    expect(useUIStore.getState().saveStatus[ep2.id]).not.toBe('saved')

    // The Headers tab previews the same auth header Send used.
    await user.click(within(screen.getByRole('tablist', { name: 'Request sections' })).getByRole('tab', { name: 'Headers' }))
    expect(screen.getByLabelText('Auth-derived header')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show authorization value' }))
    expect(screen.getByText('Bearer draft-token')).toBeInTheDocument()
  })

  it('masks a sent API key in a saved Example even after the Auth tab is changed', async () => {
    const user = userEvent.setup()
    const apiKeyEndpoint = { ...ep2, auth_type: 'api_key' as const, auth_config: { type: 'api_key' as const, keyHeader: 'X-Key', keyVariable: 'apiKey' } }
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [mockEndpoints[0], apiKeyEndpoint, ...mockEndpoints.slice(2)] })),
      http.get('https://example.com/auth-check', () => HttpResponse.json({ ok: true })),
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], id: '01NEWEXAMPLE0000000000000B' } }, { status: 201 })
      }),
    )
    setMockGlobalVariables([{ key: 'apiKey', value: 'real-key' }])
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'GET', url: 'https://example.com/auth-check', headers: [], body: '' },
      },
    })

    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'))

    await user.click(within(screen.getByRole('tablist', { name: 'Request sections' })).getByRole('tab', { name: 'Auth' }))
    await user.click(screen.getByRole('button', { name: 'No Auth' }))
    await user.click(screen.getByRole('button', { name: 'Save as example' }))
    await user.type(screen.getByLabelText('Example name'), 'Keyed')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect(capturedBody).toMatchObject({ request_headers: { 'X-Key': '[redacted]' } })
    expect(JSON.stringify(capturedBody)).not.toContain('real-key')
  })

  // ── Base URL prop wiring (WorkspacePage passes `resolvedBaseUrl` raw and
  // `displayBaseUrl`/`displayBaseUrlSource` separately, already-resolved, for the URL
  // bar chip — see WorkspacePage.tsx). Passing the already-resolved value into
  // `resolvedBaseUrl` too would double-resolve it: an env `baseUrl` override wouldn't
  // find its own `{{baseUrl}}` placeholder anymore (already substituted) and would
  // incorrectly take the full-override branch against the resolved-not-raw string. ──

  // `baseUrl` is a Global variable here (env-scope no longer overrides project.base_url
  // at all, per the 2026-09-12 reserved-key rule) — the vehicle changed, but this is
  // still guarding against the same original regression: WorkspacePage passing an
  // already-resolved string into `resolvedBaseUrl` would double-resolve it (a variable
  // win wouldn't find its own `{{baseUrl}}` placeholder anymore, since it's already
  // been substituted).
  it('sends using the raw templated project.base_url (resolvedBaseUrl), not the pre-resolved display value', async () => {
    const user = userEvent.setup()

    server.use(
      http.get('https://rx-stg.isupply.tech/isupply-staging/users', () =>
        HttpResponse.json({ ok: true }),
      ),
    )
    setMockGlobalVariables([{ key: 'baseUrl', value: 'rx-stg.isupply.tech' }])

    const { queryClient } = renderWithProviders(
      <RequestPanel
        canEdit
        tab={tab(ep1)}
        resolvedBaseUrl="https://{{baseUrl}}/isupply-staging/"
        displayBaseUrl="https://rx-stg.isupply.tech/isupply-staging/"
        displayBaseUrlSource="project"
      />,
    )
    await waitForEndpointLoaded()
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toHaveLength(1))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'),
    )
  })

  // ── Base URL toggle (URLBar's Base URL chip switched off) ──────────────────

  it('sends the url exactly as typed, ignoring the project Base URL, once the toggle is off', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('https://other-host.example.com/users', () => HttpResponse.json({ ok: true })),
    )

    renderWithProviders(
      <RequestPanel canEdit tab={tab(ep1)} resolvedBaseUrl="https://api.example.com" displayBaseUrl="https://api.example.com" />,
    )
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    await user.click(await screen.findByRole('button', { name: 'Turn off for this request' }))
    await user.clear(screen.getByRole('combobox', { name: 'Request URL' }))
    await user.type(screen.getByRole('combobox', { name: 'Request URL' }), 'https://other-host.example.com/users')

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'),
    )
  })

  it('marks the Auth tab "off" while the Base URL toggle is off, and shows a banner in the Auth panel', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <RequestPanel canEdit tab={tab(ep1)} resolvedBaseUrl="https://api.example.com" displayBaseUrl="https://api.example.com" />,
    )
    await waitForEndpointLoaded()
    expect(screen.queryByRole('tab', { name: 'Auth off' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Base URL:/ }))
    await user.click(await screen.findByRole('button', { name: 'Turn off for this request' }))

    expect(screen.getByRole('tab', { name: 'Auth off' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Auth off' }))
    expect(screen.getByText(/no auth will be sent/i)).toBeInTheDocument()
  })

  // ── Pre-flight refusal for single-request Send (2026-08-20 UX audit §19-4) ──

  describe('pre-flight refusal', () => {
    it('blocks Send and shows a banner naming the unresolved variable, without firing the request', async () => {
      const user = userEvent.setup()
      let dispatched = false
      server.use(
        http.get('https://example.com/blocked', () => {
          dispatched = true
          return HttpResponse.json({})
        }),
      )

      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/blocked?token={{missingToken}}', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByText(/Send blocked/i)).toBeInTheDocument()
      // role=alert so a screen reader hears the refusal (UX-a11y-send-result-not-announced)
      expect(screen.getByRole('alert')).toHaveTextContent(/Send blocked/i)
      expect(screen.getByRole('button', { name: 'missingToken' })).toBeInTheDocument()
      expect(dispatched).toBe(false)
    })

    it("names the unresolved variable with its braces in the banner button's tooltip", async () => {
      const user = userEvent.setup()

      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/blocked?token={{missingToken}}', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByText(/Send blocked/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'missingToken' })).toHaveAttribute(
        'title',
        'Open the Variables panel to define {{missingToken}}',
      )
    })

    it("keeps an already-braced path param unchanged in the banner button's tooltip", async () => {
      const user = userEvent.setup()

      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/cart/{id}', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByText(/Send blocked/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '{id}' })).toHaveAttribute(
        'title',
        'Open the Variables panel to define {id}',
      )
    })

    it('sends with a defined but empty variable, then names it in a note that clears once it has a value (UX-variable-empty-resolves-green)', async () => {
      const user = userEvent.setup()
      let dispatchedUrl: string | null = null
      server.use(
        http.get(/^https:\/\/example\.com\/api\//, ({ request }) => {
          dispatchedUrl = request.url
          return HttpResponse.json({})
        }),
      )
      useUIStore.setState({
        sessionOverrides: { apiVersion: '' },
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/api/{{apiVersion}}/books', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      expect(screen.queryByText(/Send used an empty value/)).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(dispatchedUrl).toBe('https://example.com/api//books'))
      const note = await screen.findByText(/Send used an empty value/)
      expect(note.closest('[role="status"]')).toHaveTextContent('apiVersion has an empty session value. Send used an empty value.')
      expect(screen.queryByText(/Send blocked/i)).not.toBeInTheDocument()

      act(() => useUIStore.setState({ sessionOverrides: { apiVersion: 'v2' } }))
      await waitFor(() => expect(screen.queryByText(/Send used an empty value/)).not.toBeInTheDocument())
    })

    it('shows no empty-variable note when nothing was sent (a URL with no host)', async () => {
      const user = userEvent.setup()
      useUIStore.setState({
        sessionOverrides: { apiVersion: '' },
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: '/api/{{apiVersion}}/books', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(useExecutionStore.getState().tabs[ep1.id]?.status).toBe('error'))
      expect(screen.queryByText(/Send used an empty value/)).not.toBeInTheDocument()
    })

    it('pauses a Send whose request still holds a [redacted] placeholder, names the field, and sends on Send anyway (UX-send-redacted-placeholder)', async () => {
      const user = userEvent.setup()
      const sent: (string | null)[] = []
      server.use(
        http.get('https://example.com/me', ({ request }) => {
          sent.push(request.headers.get('X-Session'))
          return HttpResponse.json({})
        }),
      )
      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/me', headers: [{ id: 'h1', key: 'X-Session', value: '[redacted]', enabled: true }], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      await user.click(screen.getByRole('button', { name: 'Send request' }))

      const note = await screen.findByRole('alert')
      expect(note).toHaveTextContent('Not sent: X-Session still [redacted]')
      expect(within(note).getByRole('button', { name: 'X-Session' })).toBeInTheDocument()
      expect(sent).toEqual([])

      await user.click(within(note).getByRole('button', { name: 'X-Session' }))
      expect(useUIStore.getState().activeSubTab[ep1.id]).toBe('headers')

      await user.click(screen.getByRole('button', { name: 'Send anyway' }))
      await waitFor(() => expect(sent).toEqual(['[redacted]']))
      expect(screen.queryByText(/Not sent:/)).not.toBeInTheDocument()
    })

    it('pauses a Send whose URL path still holds [redacted], as a History row saves a Secret value (HIST-MASK-URL-SECRETS)', async () => {
      const user = userEvent.setup()
      const sent: string[] = []
      server.use(
        http.get(/^https:\/\/example\.com\/keys\//, ({ request }) => {
          sent.push(request.url)
          return HttpResponse.json({})
        }),
      )
      useUIStore.setState({
        requestDrafts: { [ep1.id]: { method: 'GET', url: 'https://example.com/keys/[redacted]/usage', headers: [], body: '' } },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      await user.click(screen.getByRole('button', { name: 'Send request' }))

      const note = await screen.findByRole('alert')
      expect(note).toHaveTextContent('Not sent: path segment 2 still [redacted]')
      expect(sent).toEqual([])
    })

    it('clears the [redacted] note once the field has a real value, and sends without pausing', async () => {
      const user = userEvent.setup()
      const sent: (string | null)[] = []
      server.use(
        http.get('https://example.com/me', ({ request }) => {
          sent.push(request.headers.get('X-Session'))
          return HttpResponse.json({})
        }),
      )
      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/me', headers: [{ id: 'h1', key: 'X-Session', value: '[redacted]', enabled: true }], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      await user.click(screen.getByRole('button', { name: 'Send request' }))
      await screen.findByText(/Not sent:/)

      act(() =>
        useUIStore.setState((state) => ({
          requestDrafts: { ...state.requestDrafts, [ep1.id]: { ...state.requestDrafts[ep1.id], headers: [{ id: 'h1', key: 'X-Session', value: 'sess-123', enabled: true }] } },
        })),
      )
      await waitFor(() => expect(screen.queryByText(/Not sent:/)).not.toBeInTheDocument())

      await user.click(screen.getByRole('button', { name: 'Send request' }))
      await waitFor(() => expect(sent).toEqual(['sess-123']))
    })

    it('opens the Variables panel on the tab\'s own project when the banner\'s variable name is clicked', async () => {
      const user = userEvent.setup()
      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/{{missingToken}}', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      await user.click(screen.getByRole('button', { name: 'Send request' }))
      await screen.findByText(/Send blocked/i)

      await user.click(screen.getByRole('button', { name: 'missingToken' }))

      expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
      expect(useUIStore.getState().pendingVariableKeyToFocus).toBe('missingToken')
      expect(useUIStore.getState().selectedProjectId).toBe(projectId)
    })

    it('opens Params when an unresolved path param in the banner is clicked', async () => {
      const user = userEvent.setup()
      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/cart/:cart', headers: [], body: '' },
        },
        activeSubTab: { [ep1.id]: 'headers' },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      await user.click(screen.getByRole('button', { name: 'Send request' }))
      await screen.findByText(/Send blocked/i)

      await user.click(screen.getByRole('button', { name: ':cart' }))

      expect(useUIStore.getState().activeSubTab[ep1.id]).toBe('params')
      expect(await screen.findByLabelText('Path param cart value')).toBeInTheDocument()
    })

    it('does not block Send when every variable resolves', async () => {
      const user = userEvent.setup()
      server.use(
        http.get('https://example.com/live-test', () => HttpResponse.json({ ok: true })),
      )
      useUIStore.setState({
        requestDrafts: {
          [ep1.id]: { method: 'GET', url: 'https://example.com/live-test', headers: [], body: '' },
        },
      })

      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() =>
        expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'),
      )
      expect(screen.queryByText(/Send blocked/i)).not.toBeInTheDocument()
    })
  })

  // ── Post-response contract nudge ──────────────────────────────────────────

  describe('contract nudge', () => {
    function seedSuccessResponse(endpointId: string) {
      useExecutionStore.setState({
        tabs: {
          [endpointId]: {
            status: 'success',
            response: { status: 200, statusText: 'OK', headers: {}, body: '{"id":1}', durationMs: 5 },
            error: null,
            lastExecutedRequest: null,
          },
        },
      })
    }

    it('shows no banner after a 2xx response when no resource is linked', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id)

      await screen.findByLabelText('Response status code')
      expect(screen.queryByText(/save this response shape as your contract/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /dismiss contract nudge/i })).not.toBeInTheDocument()
    })

    it('opens the extract dialog when the summary card asks for it', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id)
      await screen.findByLabelText('Response status code')

      act(() => useUIStore.getState().requestExtract(ep1.id))

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })
  })

  // ── Example nudge: an endpoint whose Resource the sender owns or the viewer cannot link
  //    (UX-sync-missing-response-contracts) ─────────────────────────────────────────────

  describe('example nudge', () => {
    const syncedEndpoint = { ...ep1, resource_id: null, source: { key: 'GET /users', removed_at: null } }
    const NUDGE = /defines no response shape/i
    let exampleRequests = 0

    beforeEach(() => {
      exampleRequests = 0
    })

    function seedResponse(endpointId: string, status = 200, body = '{"id":1}') {
      useExecutionStore.setState({
        tabs: {
          [endpointId]: {
            status: 'success',
            response: { status, statusText: 'OK', headers: {}, body, durationMs: 5 },
            error: null,
            lastExecutedRequest: null,
          },
        },
      })
    }

    function serveEndpoint(endpoint: typeof ep1, examples: unknown[] = []) {
      server.use(
        http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })),
        http.get(`${API}/endpoints/:endpointId/examples`, () => {
          exampleRequests += 1
          return HttpResponse.json({ data: examples })
        }),
      )
    }

    /** Renders a synced endpoint (or a plain one) and waits until what the nudge depends on has loaded. */
    async function renderLoaded(opts: { canEdit?: boolean; synced?: boolean } = {}) {
      if (opts.synced ?? true) server.use(syncedProjectIntegrationsHandler())
      const rendered = renderWithProviders(<RequestPanel canEdit={opts.canEdit ?? true} tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      if (opts.synced ?? true) {
        await waitFor(() => expect(rendered.queryClient.getQueryData(projectIntegrationsQueryKey(projectId))).toBeDefined())
      }
      return rendered
    }

    /** Lets a request the nudge's guards should have prevented start, so "no request" is a real claim. */
    async function flushRequests() {
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })
    }

    it('offers Save as Example, not Save as Resource, on a synced endpoint with no Resource', async () => {
      serveEndpoint(syncedEndpoint)
      await renderLoaded()
      seedResponse(ep1.id)

      expect(await screen.findByText(NUDGE)).toBeInTheDocument()
      expect(screen.getByText(/the next push brings one in once the code returns a Resource/i)).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Save as example' })).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Save as Resource' })).not.toBeInTheDocument()
      expect(screen.queryByText(/save this response shape as your contract/i)).not.toBeInTheDocument()
    })

    it('counts a plain-text 2xx body as something worth an example', async () => {
      serveEndpoint(syncedEndpoint)
      await renderLoaded()
      seedResponse(ep1.id, 200, 'OK')

      expect(await screen.findByText(NUDGE)).toBeInTheDocument()
    })

    it('opens the Save as Example dialog from the nudge', async () => {
      const user = userEvent.setup()
      serveEndpoint(syncedEndpoint)
      await renderLoaded()
      seedResponse(ep1.id)

      await screen.findByText(NUDGE)
      await user.click(screen.getByRole('button', { name: 'Save as example' }))
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('can be dismissed, and the header button comes back', async () => {
      const user = userEvent.setup()
      serveEndpoint(syncedEndpoint)
      await renderLoaded()
      seedResponse(ep1.id)

      await user.click(await screen.findByRole('button', { name: /dismiss example nudge/i }))
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Save as example' })).toHaveLength(1)
    })

    it('shows while the team has only generated examples', async () => {
      serveEndpoint(syncedEndpoint, [{ ...mockExamples[0], generated: true }])
      await renderLoaded()
      seedResponse(ep1.id)

      expect(await screen.findByText(NUDGE)).toBeInTheDocument()
    })

    it('stays away once the team has an example of its own', async () => {
      serveEndpoint(syncedEndpoint, [{ ...mockExamples[0], generated: false }])
      const { queryClient } = await renderLoaded()
      seedResponse(ep1.id)

      await waitFor(() => expect(queryClient.getQueryData(exampleListQueryKey(ep1.id))).toBeDefined())
      await flushRequests()
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Save as example' })).toHaveLength(1)
    })

    it('waits for the example list instead of flashing while it loads', async () => {
      let release: () => void = () => {}
      const gate = new Promise<void>((resolve) => { release = resolve })
      server.use(
        http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [syncedEndpoint] })),
        http.get(`${API}/endpoints/:endpointId/examples`, async () => {
          exampleRequests += 1
          await gate
          return HttpResponse.json({ data: [] })
        }),
      )
      await renderLoaded()
      seedResponse(ep1.id)

      await waitFor(() => expect(exampleRequests).toBe(1))
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      release()
      expect(await screen.findByText(NUDGE)).toBeInTheDocument()
    })

    it('stays quiet when the example list cannot be loaded', async () => {
      server.use(
        http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [syncedEndpoint] })),
        http.get(`${API}/endpoints/:endpointId/examples`, () => {
          exampleRequests += 1
          return HttpResponse.json({ message: 'Server Error' }, { status: 500 })
        }),
      )
      const { queryClient } = await renderLoaded()
      seedResponse(ep1.id)

      await waitFor(() => expect(queryClient.getQueryState(exampleListQueryKey(ep1.id))?.status).toBe('error'))
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
    })

    it('does not show once the endpoint has a Resource', async () => {
      serveEndpoint({ ...syncedEndpoint, resource_id: 'res-1' })
      await renderLoaded()
      seedResponse(ep1.id)

      await screen.findByRole('button', { name: 'Save as example' })
      await flushRequests()
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(exampleRequests).toBe(0)
    })

    it('does not show before any response', async () => {
      serveEndpoint(syncedEndpoint)
      await renderLoaded()
      await flushRequests()

      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(exampleRequests).toBe(0)
    })

    it.each([[404, '{"message":"Not found"}'], [500, '{"message":"Server Error"}']])('does not show after a %i response', async (status, body) => {
      serveEndpoint(syncedEndpoint)
      await renderLoaded()
      seedResponse(ep1.id, status, body)

      await screen.findByRole('button', { name: 'Save as example' })
      await flushRequests()
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(exampleRequests).toBe(0)
    })

    it('does not show after a 204 with no body, or a blank one', async () => {
      serveEndpoint(syncedEndpoint)
      const { unmount } = await renderLoaded()
      seedResponse(ep1.id, 204, '')
      await screen.findByRole('button', { name: 'Save as example' })
      await flushRequests()
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(exampleRequests).toBe(0)
      unmount()

      await renderLoaded()
      seedResponse(ep1.id, 200, '  \n')
      await flushRequests()
      expect(screen.queryByText(NUDGE)).not.toBeInTheDocument()
      expect(exampleRequests).toBe(0)
    })

    it('tells a member without edit rights what they can do, and offers no Save as Resource', async () => {
      serveEndpoint({ ...ep1, resource_id: null, source: null })
      await renderLoaded({ canEdit: false, synced: false })
      seedResponse(ep1.id)

      expect(await screen.findByText(/save this response as an example.*needs edit access/i)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Save as Resource' })).not.toBeInTheDocument()
      expect(screen.queryByText(/save this response shape as your contract/i)).not.toBeInTheDocument()
    })
  })

  // ── Save as Resource (2026-08-21 UX audit, Signature Experience #1; 2026-10-05 UX
  //    audit UX-response-duplicate-extract-cta + UX-response-extract-nonjson) ────────

  describe('Save as Resource', () => {
    function seedSuccessResponse(endpointId: string, body = '{"id":1}', headers: Record<string, string> = {}) {
      useExecutionStore.setState({
        tabs: {
          [endpointId]: {
            status: 'success',
            response: { status: 200, statusText: 'OK', headers, body, durationMs: 5 },
            error: null,
            lastExecutedRequest: null,
          },
        },
      })
    }

    it('is not offered in the response header while no resource is linked (the summary card has "Use this response")', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id)

      await screen.findByLabelText('Response status code')
      expect(screen.queryByRole('button', { name: 'Save as Resource' })).not.toBeInTheDocument()
    })

    it('is not offered for a 2xx response that is not JSON', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id, '<!doctype html><html><body>Hi</body></html>', { 'content-type': 'text/html' })

      await screen.findByText(/HTML response/)
      expect(screen.queryByRole('button', { name: 'Save as Resource' })).not.toBeInTheDocument()
    })

    it('is offered in full screen even with no linked resource, since the summary card is hidden there', async () => {
      const user = userEvent.setup()
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id)

      act(() => useUIStore.getState().setResponseFullScreen(ep1.id, true))
      await user.click(await screen.findByRole('button', { name: 'Save as Resource' }))

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('is not offered in full screen to a member who cannot edit', async () => {
      renderWithProviders(<RequestPanel canEdit={false} tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id)

      act(() => useUIStore.getState().setResponseFullScreen(ep1.id, true))
      await screen.findByRole('button', { name: 'Exit full screen' })
      expect(screen.queryByRole('button', { name: 'Save as Resource' })).not.toBeInTheDocument()
    })

    it('stays one quiet icon in the header once the endpoint already has a linked resource', async () => {
      server.use(
        http.get(`${API}/projects/:id/endpoints`, () =>
          HttpResponse.json({ data: [{ ...ep1, resource_id: 'res-1' }] }),
        ),
      )
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedSuccessResponse(ep1.id)

      const button = await screen.findByRole('button', { name: 'Save as Resource' })
      expect(button.className).not.toContain('text-primary')
    })
  })

  // ── One header row: sections, status, view mode and the actions ───────────

  describe('the response header row', () => {
    function seedResponse(tabId: string, status: number, body = '{"id":1}') {
      useExecutionStore.setState({
        tabs: {
          [tabId]: {
            status: 'success',
            response: { status, statusText: status === 401 ? 'Unauthorized' : 'OK', headers: {}, body, durationMs: 5 },
            error: null,
            lastExecutedRequest: null,
          },
        },
      })
    }

    it('puts the sections, status, view mode and Save as example / Full screen in one row', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedResponse(ep1.id, 200)

      const status = await screen.findByLabelText('Response status code')
      const row = status.closest('.h-8') as HTMLElement
      expect(within(row).getByRole('tab', { name: 'Body' })).toBeInTheDocument()
      expect(within(row).getByRole('tab', { name: /pretty/i })).toBeInTheDocument()
      expect(within(row).getByRole('button', { name: 'Save as example' })).toBeInTheDocument()
      expect(within(row).getByRole('button', { name: 'Full screen' })).toBeInTheDocument()
      expect(screen.queryByText(/^Response$/)).not.toBeInTheDocument()
    })

    it('offers Add auth on a 401 that sent no auth, and opens the Auth tab', async () => {
      const user = userEvent.setup()
      renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
      await waitForEndpointLoaded()
      seedResponse(ep2.id, 401)

      await user.click(await screen.findByRole('button', { name: 'Add auth' }))

      expect(useUIStore.getState().activeSubTab[ep2.id]).toBe('auth')
    })

    it('offers no Add auth when the 401 went out with auth', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
      await waitForEndpointLoaded()
      seedResponse(ep1.id, 401)

      await screen.findByLabelText('Response status code')
      expect(screen.queryByRole('button', { name: 'Add auth' })).not.toBeInTheDocument()
    })

    it('offers no Add auth when the 401 went out with a hand-written Authorization header', async () => {
      renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
      await waitForEndpointLoaded()
      seedResponse(ep2.id, 401)
      act(() => {
        useExecutionStore.getState().setLastExecutedRequest(ep2.id, { method: 'POST', url: '/users', headers: { Authorization: 'Bearer x' }, body: null })
      })

      await screen.findByLabelText('Response status code')
      expect(screen.queryByRole('button', { name: 'Add auth' })).not.toBeInTheDocument()
    })

    it('offers Add auth on a History tab too', async () => {
      const user = userEvent.setup()
      const historyTab: WorkspaceTab = { type: 'history', id: 'history:entry-1', endpointId: ep2.id, projectId, historyEntryId: 'entry-1' }
      useUIStore.setState({ requestDrafts: { [historyTab.id]: { method: 'POST', url: '/users', headers: [], body: '' } } })
      renderWithProviders(<RequestPanel canEdit tab={historyTab} />)
      seedResponse(historyTab.id, 401)

      await user.click(await screen.findByRole('button', { name: 'Add auth' }))

      expect(useUIStore.getState().activeSubTab[historyTab.id]).toBe('auth')
    })
  })

  // ── cURL edit mode reflects the live draft ─────────────────────────────────
  // Previously "Edit as cURL" built its text from lastExecutedRequest, falling back to
  // `{ headers: {}, body: null }` when nothing had been sent yet — so headers/body typed
  // into the panel but never sent silently vanished from the cURL text the moment you
  // opened Edit as cURL, and Apply & Exit would then write that emptied request back over
  // your real draft.

  describe('Edit as cURL', () => {
    it('seeds the editable cURL from the current draft headers and body when nothing has been sent yet', async () => {
      const user = userEvent.setup()
      renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
      await waitForEndpointLoaded()

      useUIStore.getState().addHeader(ep2.id)
      const headerId = useUIStore.getState().requestDrafts[ep2.id].headers[0].id
      useUIStore.getState().updateHeader(ep2.id, headerId, { key: 'X-Test', value: 'draft-value' })
      // Raw mode forced explicitly — the raw draft.body string is only ever the effective
      // body when the user is actually in Raw mode (Form mode builds it from formRows
      // instead, matching what Send would send — same builder the cURL preview now reuses).
      useUIStore.setState({ bodyModes: { [ep2.id]: 'raw' } })
      useUIStore.getState().setDraftBody(ep2.id, '{"name":"Alice"}')

      await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
      await user.click(await screen.findByText('Edit as cURL'))

      const textarea = screen.getByRole('textbox', { name: 'Edit as cURL' }) as HTMLTextAreaElement
      expect(textarea.value).toContain('X-Test: draft-value')
      expect(textarea.value).toContain('Alice')
    })

    // F-A9: parseCurl derives `-u user:pass` into authType/authConfig only — it never lands
    // in parsed.headers the way an explicit `-H "Authorization: ..."` does — so applying the
    // edited cURL used to silently drop Basic auth entirely.
    it('carries -u user:pass through as a literal Authorization header on Apply', async () => {
      const user = userEvent.setup()
      renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
      await user.click(await screen.findByText('Edit as cURL'))

      const textarea = screen.getByRole('textbox', { name: 'Edit as cURL' })
      await user.clear(textarea)
      await user.type(textarea, "curl -u alice:secret 'https://api.example.com/users'")
      // The mount-time parse of the *original* draft-derived cURL is already "Valid" the
      // instant this component renders, so a bare /Valid —/ match resolves against that
      // stale state before the 300ms debounce on our own typing ever fires. Wait for the
      // indicator to reflect the URL we just typed instead.
      await screen.findByText(/Valid — GET https:\/\/api\.example\.com\/users/)

      await user.click(screen.getByRole('button', { name: 'Apply & Exit' }))

      const headers = useUIStore.getState().requestDrafts[ep2.id].headers
      const authHeader = headers.find((h) => h.key.toLowerCase() === 'authorization')
      expect(authHeader?.value).toBe(`Basic ${btoa('alice:secret')}`)
    })

    // Send from the cURL editor runs the checks against the edited request, not the draft it replaced.
    it('sends an edited cURL that dropped the draft\'s [redacted] header without pausing', async () => {
      const user = userEvent.setup()
      const sent: (string | null)[] = []
      server.use(
        http.get('https://example.com/me/profile', ({ request }) => {
          sent.push(request.headers.get('X-Session'))
          return HttpResponse.json({})
        }),
      )
      useUIStore.setState({
        requestDrafts: {
          [ep2.id]: { method: 'GET', url: 'https://example.com/me', headers: [{ id: 'h1', key: 'X-Session', value: '[redacted]', enabled: true }], body: '' },
        },
      })
      renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
      await user.click(await screen.findByText('Edit as cURL'))
      const textarea = screen.getByRole('textbox', { name: 'Edit as cURL' })
      await user.clear(textarea)
      await user.type(textarea, "curl -H 'X-Session: sess-123' 'https://example.com/me/profile'")
      // The draft's own cURL is already "Valid"; wait for the parse of the typed one.
      await screen.findByText(/Valid — GET https:\/\/example\.com\/me\/profile/)
      await user.keyboard('{Control>}{Enter}{/Control}')

      await waitFor(() => expect(sent).toEqual(['sess-123']))
      expect(screen.queryByText(/Not sent:/)).not.toBeInTheDocument()
    })
  })
})

describe('RequestPanel — Copy as cURL shortcut', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
  })

  it('Ctrl+Shift+C copies the edited draft as cURL', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    const urlInput = screen.getByDisplayValue('/users')
    await user.clear(urlInput)
    await user.type(urlInput, '/users/42')
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toContain('/users/42')
    writeText.mockRestore()
  })

  it('keeps a built-in’s previewed value across re-renders', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.type(screen.getByDisplayValue('/users'), '/{{{{$guid}}')
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    // Copying flips the "copied" state, so the panel has rendered again before the second copy.
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))

    expect(writeText.mock.calls[0][0]).toMatch(/users\/[0-9a-f-]{36}/)
    expect(writeText.mock.calls[1][0]).toBe(writeText.mock.calls[0][0])
    writeText.mockRestore()
  })
})

// UX-env-prod-send-unguarded (decided 2026-10-15): a write Send at a production-like
// environment asks once per login session; reads never ask.
describe('RequestPanel — production environment confirmation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
  })

  function activateEnvironment(name: string) {
    server.use(
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-x', project_id: projectId, name, is_active: false, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-x' })
  }

  async function renderWithDraft(method: 'GET' | 'HEAD' | 'OPTIONS' | 'POST' | 'DELETE', onDispatch: () => void) {
    server.use(
      http.all('https://example.com/orders', () => {
        onDispatch()
        return HttpResponse.json({ ok: true })
      }),
    )
    useUIStore.setState({
      // HEAD/OPTIONS aren't in HttpMethod; they reach a draft through Edit as cURL, which casts the same way.
      requestDrafts: { [ep2.id]: { method: method as HttpMethod, url: 'https://example.com/orders', headers: [], body: '' } },
    })
    const { queryClient } = renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())
  }

  it('asks before a POST Send, sends nothing on Cancel, and sends on confirm', async () => {
    const user = userEvent.setup()
    activateEnvironment('Production')
    let dispatched = 0
    await renderWithDraft('POST', () => { dispatched += 1 })

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dialog).toHaveTextContent('“Production” looks like production. This POST request can change real data there.')

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(dispatched).toBe(0)
    expect(useUIStore.getState().productionRunConfirmed).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await user.click(await screen.findByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))
    expect(useUIStore.getState().productionRunConfirmed).toBe(true)
  })

  it('asks when Search everywhere sends the request, and sends nothing until confirmed', async () => {
    const user = userEvent.setup()
    activateEnvironment('Production')
    let dispatched = 0
    await renderWithDraft('POST', () => { dispatched += 1 })

    act(() => useUIStore.getState().triggerSendActiveRequest(ep2.id))
    const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dispatched).toBe(0)

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(dispatched).toBe(0)
  })

  it('asks on Ctrl/Cmd+Enter too, and only once per login session', async () => {
    const user = userEvent.setup()
    activateEnvironment('EU Live')
    let dispatched = 0
    await renderWithDraft('DELETE', () => { dispatched += 1 })

    await user.keyboard('{Control>}{Enter}{/Control}')
    await user.click(await screen.findByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))

    await user.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(dispatched).toBe(2))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('never asks for a GET', async () => {
    const user = userEvent.setup()
    activateEnvironment('Production')
    let dispatched = 0
    await renderWithDraft('GET', () => { dispatched += 1 })

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(dispatched).toBe(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('never asks for a HEAD or an OPTIONS', async () => {
    const user = userEvent.setup()
    activateEnvironment('Production')
    let dispatched = 0
    await renderWithDraft('HEAD', () => { dispatched += 1 })

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(dispatched).toBe(1))
    // HEAD/OPTIONS only reach a draft through Edit as cURL (`-X OPTIONS`), not the method picker.
    act(() => useUIStore.setState((st) => ({
      requestDrafts: { ...st.requestDrafts, [ep2.id]: { ...st.requestDrafts[ep2.id], method: 'OPTIONS' as HttpMethod } },
    })))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(dispatched).toBe(2))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks when Edit as cURL turns a GET into a POST and sends it', async () => {
    const user = userEvent.setup()
    activateEnvironment('Production')
    let dispatched = 0
    await renderWithDraft('GET', () => { dispatched += 1 })

    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Edit as cURL'))
    const textarea = screen.getByRole('textbox', { name: 'Edit as cURL' })
    await user.clear(textarea)
    await user.type(textarea, "curl -X POST 'https://example.com/orders'")
    await screen.findByText(/Valid — POST https:\/\/example\.com\/orders/)
    await user.keyboard('{Control>}{Enter}{/Control}')

    const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dialog).toHaveTextContent('This POST request can change real data there.')
    expect(dispatched).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))
  })

  it('sends a POST straight away on a pre-prod environment', async () => {
    const user = userEvent.setup()
    activateEnvironment('pre-prod')
    let dispatched = 0
    await renderWithDraft('POST', () => { dispatched += 1 })

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(dispatched).toBe(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

// ADR 038 §4 (F24c): a synced endpoint's Body Form shows the contract's samples for the request
// fields the team hasn't saved. `ep2` owns `mockDTO`: `email` (required, example user@example.com)
// and `role` (optional, example admin).
describe('RequestPanel — contract samples on a synced endpoint', () => {
  const SEND_URL = 'https://example.com/users'

  function synced(body: string | null) {
    return { ...ep2, path: SEND_URL, body, body_mode: 'form' as const, source: { key: 'POST /users', removed_at: null } }
  }

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
  })

  it('shows the samples without an unsaved dot, sends the required one and saves only the team values', async () => {
    let current = synced('{\n  "role": "user"\n}')
    let sent: unknown
    let saved: Record<string, unknown> | undefined
    server.use(
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [current] })),
      http.post(SEND_URL, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        saved = (await request.json()) as Record<string, unknown>
        current = { ...current, body: saved.body as string }
        return HttpResponse.json({ data: current })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    const sample = await screen.findByRole('combobox', { name: 'Row value (sample)' })
    expect(sample).toHaveValue('user@example.com')
    expect(screen.getByRole('checkbox', { name: 'Enable row email' })).toBeChecked()
    expect(useUIStore.getState().saveStatus[ep2.id]).not.toBe('unsaved')

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(sent).toEqual({ role: 'user', email: 'user@example.com' }))

    // `role` is an enum field, so its value is picked from the allowed values (ENUM-INPUT).
    const role = screen.getAllByRole('combobox', { name: 'Row value' })[0]
    expect(role).toHaveTextContent('user')
    await user.click(role)
    await user.click(await screen.findByRole('option', { name: 'admin' }))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('unsaved'))
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(saved).toBeDefined())
    expect(JSON.parse(saved!.body as string)).toEqual({ role: 'admin' })
  })

  describe('an empty query parameter that has a contract sample', () => {
    const ITEMS_URL = 'https://example.com/items'
    const doc = { key: 'per_page', description: null, type: 'integer', required: true, enum_values: null, enum_labels: null, example: null, default_value: null, sample: '15' }
    const items = { ...ep1, path: ITEMS_URL, auth_type: 'none' as const, auth_config: null, source: { key: 'GET /items', removed_at: null }, query_param_docs: [doc] }

    function captureItemsSend() {
      const sent: string[] = []
      server.use(
        syncedProjectIntegrationsHandler(),
        http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [items] })),
        http.get(ITEMS_URL, ({ request }) => {
          sent.push(request.url)
          return HttpResponse.json({ ok: true })
        }),
      )
      return sent
    }

    it('is sent with the sample from an endpoint tab, while the URL bar keeps it empty', async () => {
      const sent = captureItemsSend()
      useUIStore.setState({ requestDrafts: { [items.id]: { method: 'GET', url: `${ITEMS_URL}?per_page=`, headers: [], body: '' } } })
      const user = userEvent.setup()
      renderWithProviders(<RequestPanel canEdit tab={tab(items)} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(sent).toEqual([`${ITEMS_URL}?per_page=15`]))
      expect(useUIStore.getState().requestDrafts[items.id]?.url).toBe(`${ITEMS_URL}?per_page=`)
    })

    it('is sent as recorded from a History tab', async () => {
      const sent = captureItemsSend()
      const historyTab: WorkspaceTab = { type: 'history', id: 'history:entry-1', endpointId: items.id, projectId, historyEntryId: 'entry-1' }
      useUIStore.setState({ requestDrafts: { [historyTab.id]: { method: 'GET', url: `${ITEMS_URL}?per_page=`, headers: [], body: '' } } })
      const user = userEvent.setup()
      renderWithProviders(<RequestPanel canEdit tab={historyTab} />)
      await waitForEndpointLoaded()

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(sent).toEqual([`${ITEMS_URL}?per_page=`]))
    })
  })

  it('seeds no DTO values of its own while the project\'s integrations are still loading', async () => {
    let releaseIntegrations: () => void = () => {}
    const integrationsReady = new Promise<void>((resolve) => { releaseIntegrations = resolve })
    server.use(
      http.get(`${API}/projects/:projectId/integrations`, async ({ params }) => {
        await integrationsReady
        return HttpResponse.json({ data: [{
          id: '01JRTEST000000INTEGRATION1', project_id: params.projectId as string, key: 'pms', token_last_four: 'wxyz',
          last_synced_at: null, last_status: null, last_summary: null, last_source: null, last_error: null,
          created_at: '2026-09-28T00:00:00.000000Z',
        }] })
      }),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [synced(null)] })),
    )
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    // The DTO and its fields load meanwhile; the Body editor must wait for `managed`.
    await new Promise((r) => setTimeout(r, 200))
    expect(useUIStore.getState().formRows[ep2.id] ?? []).toEqual([])

    releaseIntegrations()
    await waitFor(() => expect(useUIStore.getState().formRows[ep2.id]?.map((r) => [r.key, r.sample, r.enabled]))
      .toEqual([['email', true, true], ['role', true, false]]))
    expect(useUIStore.getState().saveStatus[ep2.id]).not.toBe('unsaved')
  })
})

describe('RequestPanel — trying sync-owned fields on a synced endpoint (F24-RUN)', () => {
  const SOURCE_URL = 'https://example.com/users'

  function synced(overrides: Partial<typeof ep1> = {}) {
    return {
      ...ep1,
      path: SOURCE_URL,
      auth_type: 'none' as const,
      query_params: [{ key: 'status', value: 'open', enabled: true }],
      source: { key: 'GET /users', removed_at: null },
      ...overrides,
    }
  }

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
  })

  it('sends the tried method, path and query key, keeps the tab saved, and saves only the team values', async () => {
    let current = synced()
    let sent: { method: string; url: string } | undefined
    let saved: Record<string, unknown> | undefined
    server.use(
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [current] })),
      http.post('https://example.com/people', ({ request }) => {
        sent = { method: request.method, url: request.url }
        return HttpResponse.json({ ok: true })
      }),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        saved = (await request.json()) as Record<string, unknown>
        current = { ...current, query_params: saved.query_params as typeof current.query_params, updated_at: '2026-01-02T00:00:00.000000Z' }
        return HttpResponse.json({ data: current })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    const method = screen.getByRole('combobox', { name: 'HTTP method' })
    await waitFor(() => expect(method).toHaveAccessibleDescription(/Not saved: managed by sync\./))
    expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveAccessibleDescription(/Not saved: managed by sync\./)
    expect(screen.getAllByRole('textbox', { name: 'Parameter key' })[0]).toHaveAccessibleDescription(/Not saved: managed by sync\./)
    // The lock sits in the address bar row beside the method; there is no full-width banner row.
    const lock = screen.getAllByRole('button', { name: 'Not saved: managed by sync' })[0]
    expect(lock.parentElement?.parentElement).toContainElement(method)

    await user.click(method)
    await user.click(await screen.findByRole('option', { name: 'POST' }))
    act(() => useUIStore.getState().setDraftUrl(ep1.id, 'https://example.com/people?state=open'))

    // Only sync's fields changed: nothing to save, and the hint names sync's values.
    await waitFor(() => expect(screen.getByText('GET https://example.com/users')).toBeInTheDocument())
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved')
    expect(useUIStore.getState().draftChanges[ep1.id]).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(sent).toEqual({ method: 'POST', url: 'https://example.com/people?state=open' }))

    // A team value (the saved key's value) in the same tab is saved, under sync's key.
    act(() => useUIStore.getState().setDraftUrl(ep1.id, 'https://example.com/people?status=closed'))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('unsaved'))
    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(saved).toBeDefined())
    expect(saved).not.toHaveProperty('method')
    expect(saved).not.toHaveProperty('path')
    expect(saved!.query_params).toEqual([{ key: 'status', value: 'closed', enabled: true }])
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved'))
    // What Send uses stays on screen.
    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('POST')
  })

  it('reopens a closed tab with sync\'s method and path', async () => {
    server.use(
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [synced()] })),
    )
    useUIStore.setState({ openTabs: [tab(ep1)], activeTabId: ep1.id })
    const { unmount } = renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveAccessibleDescription(/Not saved: managed by sync/))

    act(() => {
      useUIStore.getState().setDraftMethod(ep1.id, 'DELETE')
      useUIStore.getState().setDraftUrl(ep1.id, 'https://example.com/elsewhere')
    })
    await waitFor(() => expect(screen.getByText('GET https://example.com/users')).toBeInTheDocument())
    expect(useUIStore.getState().saveStatus[ep1.id]).toBe('saved')

    act(() => useUIStore.getState().closeTab(ep1.id))
    unmount()
    act(() => useUIStore.getState().openTab(tab(ep1)))
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('GET')
    expect(useUIStore.getState().requestDrafts[ep1.id]?.url).toBe(`${SOURCE_URL}?status=open`)
  })

  it('keeps sync\'s method and path out of a Save while the project\'s integrations failed to load', async () => {
    let saved: Record<string, unknown> | undefined
    server.use(
      http.get(`${API}/projects/:projectId/integrations`, () => HttpResponse.json({ message: 'Server error' }, { status: 500 })),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [synced()] })),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        saved = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: synced({ query_params: saved.query_params as ReturnType<typeof synced>['query_params'] }) })
      }),
    )
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    act(() => {
      useUIStore.getState().setDraftMethod(ep1.id, 'DELETE')
      useUIStore.getState().setDraftUrl(ep1.id, 'https://example.com/elsewhere?status=closed')
    })
    await waitFor(() => expect(useUIStore.getState().draftChanges[ep1.id]?.map((c) => c.field)).toEqual(['queryParams']))
    await userEvent.setup().keyboard('{Control>}s{/Control}')

    await waitFor(() => expect(saved).toBeDefined())
    expect(saved).not.toHaveProperty('method')
    expect(saved).not.toHaveProperty('path')
    expect(saved!.query_params).toEqual([{ key: 'status', value: 'closed', enabled: true }])
  })

  it('shows no hint on a hand-made endpoint in a project with an integration', async () => {
    server.use(
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [synced({ source: null })] })),
    )
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    await act(() => new Promise((r) => setTimeout(r, 50)))

    expect(screen.queryByText(/Not saved: managed by sync/)).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'HTTP method' })).not.toHaveAttribute('aria-describedby')
  })
})
