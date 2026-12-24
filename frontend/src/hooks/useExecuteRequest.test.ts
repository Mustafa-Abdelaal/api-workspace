import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { QueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, mockGlobalVariables, setMockGlobalVariables, mockVariableOverrides, setMockVariableOverrides, authAreasHandler, makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import type { AuthLogin } from '@/types/authArea'
import { globalVariableQueryKey, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { projectVariableQueryKey } from '@/features/variables/queries/useProjectVariables'
import { environmentVariableQueryKey, environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import type { ProjectVariable, EnvironmentVariable } from '@/types/variable'
import type { AuthConfig } from '@/lib/authInjector'
import { clearPickedFiles, setPickedFile } from '@/lib/multipartFiles'
import { useExecuteRequest } from './useExecuteRequest'

const TAB_ID = 'tab-use-execute'
const TEST_URL = 'https://api.example.com/use-execute-test'
const API = 'http://localhost:8000/api'

/** Serves proj-1's auth areas with one login that `inherit` resolves to (ADR 039). */
function mockInheritedLogin(overrides: Partial<AuthLogin>) {
  server.use(authAreasHandler('proj-1', [makeAuthArea('proj-1', { logins: [makeAuthLogin('proj-1', overrides)] })]))
}

async function waitForAuthAreas(queryClient: QueryClient) {
  await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey('proj-1'))).toBeDefined())
}

function seedDraft(overrides: Partial<{ method: string; url: string; body: string }> = {}) {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: {
        method: (overrides.method ?? 'GET') as 'GET',
        url: overrides.url ?? TEST_URL,
        headers: [],
        body: overrides.body ?? '',
      },
    },
  })
}

function makeProjectVar(key: string, value: string): ProjectVariable {
  return { id: `pv-${key}`, project_id: 'proj-1', key, value, created_at: '', updated_at: '' }
}

function makeEnvVar(key: string, value: string | null): EnvironmentVariable {
  return { id: `ev-${key}`, environment_id: 'env-1', key, value, created_at: '', updated_at: '' }
}

/** Registers `envId` as a member of `projectId`'s environment list and sets both
 * store fields — `useGoverningEnvironment` (F-V3) only treats `activeEnvironmentId`
 * as governing when it's actually a member of the resolved project's own environment
 * list, mirroring the fixture already established in useRunScenarioSuite.test.ts. */
function activateEnvironment(envId: string, projectId = 'proj-1') {
  server.use(
    http.get(`${API}/projects/${projectId}/environments`, () =>
      HttpResponse.json({ data: [{ id: envId, project_id: projectId, name: 'Env', is_active: true, created_at: '', updated_at: '' }] }),
    ),
  )
  useUIStore.setState({ selectedProjectId: projectId, activeEnvironmentId: envId })
}


/** Global variables are account-stored (server state) — seed the MSW mock (and the auth
 *  token its handler requires) before rendering, then wait for the list to load. */
function seedGlobals(rows: Array<{ key: string; value: string | null }>) {
  useAuthStore.setState({ token: mockToken, user: mockUser })
  setMockGlobalVariables(rows)
}

async function waitForGlobals(queryClient: QueryClient) {
  await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toBeDefined())
}

describe('useExecuteRequest', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
  })

  // ── Initial state ──────────────────────────────────────────────────────────

  it('starts with isLoading = false and status = idle', () => {
    seedDraft()
    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    expect(result.current.isLoading).toBe(false)
    expect(result.current.status).toBe('idle')
  })

  // ── Wait up to ─────────────────────────────────────────────────────────────

  it.each([
    ['the tab’s own wait over the saved one', 90, 90],
    ['the saved endpoint’s wait when the tab has none', undefined, 45],
    ['no wait once the tab cleared it', null, undefined],
  ])('sends %s', async (_, draftWait, expected) => {
    // Without the desktop bridge a public address goes through the Postboy server, which is told the wait.
    const bridge = window.electronAPI
    delete window.electronAPI
    const sent: Array<Record<string, unknown>> = []
    server.use(
      http.post('*/proxy/dispatch', async ({ request }) => {
        sent.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )
    seedDraft()
    if (draftWait !== undefined) useUIStore.getState().setDraftWaitSeconds(TAB_ID, draftWait)

    try {
      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID, { waitSeconds: 45 }))
      await act(async () => { await result.current.execute() })
    } finally {
      window.electronAPI = bridge
    }

    expect(sent).toHaveLength(1)
    expect(sent[0].timeout_seconds).toBe(expected)
  })

  // ── executionStore lifecycle ───────────────────────────────────────────────

  it('sets executionStore status to loading while the request is in flight', async () => {
    let resolveRequest!: (r: Response) => void
    server.use(
      http.get(TEST_URL, () =>
        new Promise<Response>((resolve) => { resolveRequest = resolve }),
      ),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))

    act(() => { void result.current.execute() })
    await waitFor(() => expect(result.current.isLoading).toBe(true))
    expect(result.current.status).toBe('loading')

    resolveRequest(HttpResponse.json({ ok: true }) as unknown as Response)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
  })

  it('sets executionStore status to success after a 200 response', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ hello: 'world' })))
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(result.current.status).toBe('success')
    expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
  })

  it('tells the proxy which header the API key goes in', async () => {
    // Tests default `window.electronAPI` to a stub, which sends direct; `test/setup.ts` puts it back.
    delete (window as { electronAPI?: unknown }).electronAPI
    let sent: { credential_headers?: string[] } = {}
    server.use(
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'api_key', authConfig: { type: 'api_key', keyHeader: 'X-Access-Code' } }),
    )
    await act(async () => { await result.current.execute() })

    expect(result.current.status).toBe('success')
    expect(sent.credential_headers).toEqual(['X-Access-Code'])
  })

  it('Send keeps a preview tab open', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ ok: true })))
    seedDraft()
    useUIStore.setState({ openTabs: [{ type: 'endpoint', id: TAB_ID, endpointId: TAB_ID, projectId: 'proj-1', preview: true }] })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().openTabs[0].preview).toBe(false)
  })

  describe('records which extraction rules a Send actually saved (the Extractions tab says "Saved" for them)', () => {
    const rule = { id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'global' as const }

    beforeEach(() => {
      server.use(http.get(TEST_URL, () => HttpResponse.json({ data: { token: 'abc' } })))
      seedDraft()
    })

    it('records a rule whose value was written', async () => {
      useUIStore.setState({ chainRules: { [TAB_ID]: [rule] } })
      seedGlobals([])

      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      expect(useExecutionStore.getState().tabs[TAB_ID].lastAppliedRules).toEqual([rule])
      expect(mockGlobalVariables.map(({ key, value }) => ({ key, value }))).toEqual([{ key: 'token', value: 'abc' }])
    })

    it('does not record an environment rule when no environment was selected at Send time', async () => {
      useUIStore.setState({ chainRules: { [TAB_ID]: [{ ...rule, scope: 'env' }] }, activeEnvironmentId: null })

      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      expect(useExecutionStore.getState().tabs[TAB_ID].lastAppliedRules).toEqual([])
    })

    it('does not record a project rule when no project was selected at Send time', async () => {
      useUIStore.setState({ chainRules: { [TAB_ID]: [{ ...rule, scope: 'project' }] }, selectedProjectId: null })

      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      expect(useExecutionStore.getState().tabs[TAB_ID].lastAppliedRules).toEqual([])
    })

    it('does not record a rule whose save failed', async () => {
      useUIStore.setState({ chainRules: { [TAB_ID]: [rule] } })
      seedGlobals([])
      server.use(http.post(`${API}/global-variables`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })))

      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      expect(useExecutionStore.getState().tabs[TAB_ID].lastAppliedRules).toEqual([])
    })
  })

  it('sets executionStore status to error when fetch rejects (status 0)', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network down'))

    try {
      seedDraft()
      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      expect(result.current.status).toBe('error')
      expect(useExecutionStore.getState().tabs[TAB_ID].error).toBe('Network down')
    } finally {
      globalThis.fetch = original
    }
  })

  it('stops a request in flight: marks the tab stopped, not failed, and records nothing in the journal', async () => {
    server.use(
      http.get(TEST_URL, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ ok: true })
      }),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    act(() => { void result.current.execute() })
    await waitFor(() => expect(result.current.isLoading).toBe(true))

    act(() => result.current.cancel())

    await waitFor(() => expect(useExecutionStore.getState().tabs[TAB_ID].stopped).toBe(true))
    expect(useExecutionStore.getState().tabs[TAB_ID]).toMatchObject({ status: 'idle', error: null, response: null })
    expect(useJournalStore.getState().entries).toHaveLength(0)
    // Send is available again straight away.
    expect(result.current.isLoading).toBe(false)
  })

  it('stopping a Send keeps the response and executed request from the Send before it', async () => {
    let slow = false
    server.use(
      http.get(TEST_URL, async () => {
        if (slow) await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ first: true })
      }),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })
    const before = useExecutionStore.getState().tabs[TAB_ID]
    expect(before.response?.status).toBe(200)

    slow = true
    act(() => { void result.current.execute() })
    await waitFor(() => expect(result.current.isLoading).toBe(true))
    act(() => result.current.cancel())

    await waitFor(() => expect(useExecutionStore.getState().tabs[TAB_ID].stopped).toBe(true))
    const after = useExecutionStore.getState().tabs[TAB_ID]
    expect(after.status).toBe('success')
    expect(after.response).toEqual(before.response)
    expect(after.lastExecutedRequest).toEqual(before.lastExecutedRequest)
    expect(useJournalStore.getState().entries).toHaveLength(1)
  })

  it('Stop still reaches the Send in flight after the hook remounts (a tab switch)', async () => {
    server.use(
      http.get(TEST_URL, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ ok: true })
      }),
    )
    seedDraft()

    const first = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    act(() => { void first.result.current.execute() })
    await waitFor(() => expect(first.result.current.isLoading).toBe(true))
    first.unmount()

    const second = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    expect(second.result.current.isLoading).toBe(true)
    act(() => second.result.current.cancel())

    await waitFor(() => expect(second.result.current.isLoading).toBe(false))
    expect(useExecutionStore.getState().tabs[TAB_ID].stopped).toBe(true)
  })

  // ── Journal writes ─────────────────────────────────────────────────────────

  it('adds a journal entry after a successful GET', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ data: 'ok' })))
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const entries = useJournalStore.getState().entries
    expect(entries).toHaveLength(1)
    expect(entries[0].method).toBe('GET')
    expect(entries[0].url).toBe(TEST_URL)
    expect(entries[0].status).toBe(200)
    expect(entries[0].durationMs).toBeGreaterThanOrEqual(0)
    expect(entries[0].timestamp).toBeTruthy()
  })

  it('adds a journal entry for a network error (status 0)', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      seedDraft()
      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      const entries = useJournalStore.getState().entries
      expect(entries).toHaveLength(1)
      expect(entries[0].status).toBe(0)
    } finally {
      globalThis.fetch = original
    }
  })

  it('stores the endpointName in the journal entry when provided', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointName: 'List Users' }),
    )
    await act(async () => { await result.current.execute() })

    expect(useJournalStore.getState().entries[0].endpointName).toBe('List Users')
  })

  it('stores null endpointName when option is not provided', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useJournalStore.getState().entries[0].endpointName).toBeNull()
  })

  it('persists history server-side (not to the local journal) when endpointId is provided', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()

    let postedEndpointId: string | null = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/history`, async ({ params, request }) => {
        postedEndpointId = params.endpointId as string
        const body = (await request.json()) as { response_status_code: number }
        return HttpResponse.json({
          data: {
            id: 'hist-1',
            endpoint_id: params.endpointId,
            kind: 'request',
            method: 'GET',
            url: TEST_URL,
            request_headers: {},
            request_body: null,
            response_status_code: body.response_status_code,
            response_headers: {},
            response_body: '{}',
            duration_ms: 1,
            created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001' }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(postedEndpointId).toBe('01JRTESTENDPOINTID000001'))
    expect(useJournalStore.getState().entries).toHaveLength(0)
  })

  it('records a light "My recent sends" entry once the history save succeeds, with the shared URL and no headers or body', async () => {
    server.use(http.get('https://api.example.com/recent', () => HttpResponse.json({})))
    seedDraft({ url: 'https://api.example.com/recent?api_key=secret-123', method: 'GET' })
    server.use(
      http.post(`${API}/endpoints/:endpointId/history`, async ({ params, request }) => {
        const body = (await request.json()) as { url: string }
        return HttpResponse.json({
          data: {
            id: 'hist-recent-1', endpoint_id: params.endpointId, kind: 'request', method: 'GET', url: body.url,
            request_headers: {}, request_body: null, response_status_code: 200, response_headers: {}, response_body: '{}',
            duration_ms: 1, created_at: '2026-11-14T10:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001', endpointName: 'Recent thing', projectId: 'proj-1' }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(useUIStore.getState().recentSends).toHaveLength(1))
    const [send] = useUIStore.getState().recentSends
    expect(send).toMatchObject({ id: 'hist-recent-1', endpointId: '01JRTESTENDPOINTID000001', projectId: 'proj-1', method: 'GET', name: 'Recent thing', status: 200 })
    expect(Object.keys(send).sort()).toEqual(['endpointId', 'environmentName', 'id', 'method', 'name', 'projectId', 'sentAt', 'status', 'url'])
    // The same masked URL the shared history gets (credential masking itself is covered by the F-A10 tests).
    expect(send.url).toBe('https://api.example.com/recent?api_key=secret-123')
  })

  it('records no recent send for a request with no endpoint', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()
    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID, { projectId: 'proj-1' }))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().recentSends).toEqual([])
  })

  describe('History records the login a request was sent with (ADR 039 §8)', () => {
    const ENDPOINT = '01JRTESTENDPOINTID000001'
    const twoLogins = () => [
      makeAuthArea('proj-1', {
        logins: [
          makeAuthLogin('proj-1', { id: 'login-seller', name: 'Seller', auth_type: 'bearer', auth_config: { type: 'bearer', token: 'seller-token' } }),
          makeAuthLogin('proj-1', { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer', auth_config: { type: 'bearer', token: 'buyer-token' } }),
        ],
        active_login_id: 'login-buyer',
      }),
    ]

    async function sendAndCapture(areas: ReturnType<typeof twoLogins>, authType: 'inherit' | 'none', headers: Array<{ id: string; key: string; value: string; enabled: boolean }> = []) {
      let posted: Record<string, unknown> | null = null
      server.use(
        http.get(TEST_URL, () => HttpResponse.json({})),
        authAreasHandler('proj-1', areas),
        http.post(`${API}/endpoints/:endpointId/history`, async ({ params, request }) => {
          posted = (await request.json()) as Record<string, unknown>
          return HttpResponse.json({
            data: {
              id: 'hist-1', endpoint_id: params.endpointId, kind: 'request', method: 'GET', url: TEST_URL, request_headers: {}, request_body: null,
              response_status_code: 200, response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
            },
          }, { status: 201 })
        }),
      )
      useUIStore.setState({ requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers, body: '' } } })
      const { result, queryClient } = renderHookWithProviders(() =>
        useExecuteRequest(TAB_ID, { endpointId: ENDPOINT, authType, projectId: 'proj-1' }),
      )
      await waitForAuthAreas(queryClient)
      await act(async () => { await result.current.execute() })
      await waitFor(() => expect(posted).not.toBeNull())
      return posted as unknown as Record<string, unknown>
    }

    it("names the area's active login when the project has several", async () => {
      const posted = await sendAndCapture(twoLogins(), 'inherit')
      expect(posted.auth_login_name).toBe('Buyer')
    })

    it('names no login when the project has just one', async () => {
      const posted = await sendAndCapture([makeAuthArea('proj-1', { logins: [makeAuthLogin('proj-1', { name: 'Default', auth_type: 'bearer', auth_config: { type: 'bearer', token: 't' } })] })], 'inherit')
      expect(posted).not.toHaveProperty('auth_login_name')
    })

    it("names no login when the endpoint has its own auth or the request carries its own Authorization header", async () => {
      expect(await sendAndCapture(twoLogins(), 'none')).not.toHaveProperty('auth_login_name')
      expect(
        await sendAndCapture(twoLogins(), 'inherit', [{ id: 'h1', key: 'Authorization', value: 'Bearer own', enabled: true }]),
      ).not.toHaveProperty('auth_login_name')
    })
  })

  it('redacts the Authorization header before persisting to shared history, but still dispatches the real value (F-A10)', async () => {
    let capturedAuthOnWire: string | null = null
    let capturedHistoryHeaders: Record<string, string> | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuthOnWire = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        const body = (await request.json()) as { request_headers: Record<string, string> }
        capturedHistoryHeaders = body.request_headers
        return HttpResponse.json({
          data: {
            id: 'hist-1',
            endpoint_id: '01JRTESTENDPOINTID000001',
            kind: 'request',
            method: 'GET',
            url: TEST_URL,
            request_headers: body.request_headers,
            request_body: null,
            response_status_code: 200,
            response_headers: {},
            response_body: '{}',
            duration_ms: 1,
            created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [
            { id: 'h1', key: 'Authorization', value: 'Bearer secret-token', enabled: true },
            { id: 'h2', key: 'Cookie', value: 'sid=abc123', enabled: true },
            { id: 'h3', key: 'X-Session-Key', value: 'sk-123456', enabled: true },
            { id: 'h4', key: 'Accept', value: 'application/json', enabled: true },
          ],
          body: '',
        },
      },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001' }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(capturedHistoryHeaders).not.toBeNull())
    expect(capturedAuthOnWire).toBe('Bearer secret-token')
    expect(capturedHistoryHeaders!.Authorization).toBe('[redacted]')
    // UX-request-header-masking-gap: a cookie and a credential-named header are masked too.
    expect(capturedHistoryHeaders!.Cookie).toBe('[redacted]')
    expect(capturedHistoryHeaders!['X-Session-Key']).toBe('[redacted]')
    expect(capturedHistoryHeaders!.Accept).toBe('application/json')
  })

  it('reports the empty variables a dispatched request used, Params values included (UX-variable-empty-resolves-green)', async () => {
    let wireUrl: string | null = null
    server.use(
      http.get(/^https:\/\/api\.example\.com\/users/, ({ request }) => {
        wireUrl = request.url
        return HttpResponse.json({})
      }),
    )
    useUIStore.setState({
      sessionOverrides: { page: '', team: '' },
      requestDrafts: { [TAB_ID]: { method: 'GET', url: 'https://api.example.com/users/{{team}}', headers: [], body: '' } },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { queryParams: [{ key: 'page', value: '{{page}}', enabled: true }] }),
    )
    expect(result.current.sentEmptyVariables).toEqual([])
    await act(async () => { await result.current.execute() })

    expect(wireUrl).toBe('https://api.example.com/users/?page=')
    expect([...result.current.sentEmptyVariables].sort()).toEqual(['page', 'team'])
  })

  it("keeps the Secret variable values of the URL, a path parameter and a Params row for the called-URL line's masking (SEC-03)", async () => {
    server.use(http.get(/^https:\/\/api\.example\.com\/geo\//, () => HttpResponse.json({})))
    useUIStore.setState({
      sessionOverrides: { apiKey: 'AIzaSyParamsKey1', authToken: 'url-token-value-2', userSecret: 'path-secret-value-3', region: 'eu-west-1', zone: 'zone-42' },
      requestDrafts: { [TAB_ID]: { method: 'GET', url: 'https://api.example.com/geo/:owner?t={{authToken}}&r={{region}}', headers: [], body: '' } },
      pathParamDrafts: { [TAB_ID]: { owner: '{{userSecret}}' } },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { queryParams: [{ key: 'key', value: '{{apiKey}}', enabled: true }, { key: 'z', value: '{{zone}}', enabled: true }] }),
    )
    await act(async () => { await result.current.execute() })

    const stored = useExecutionStore.getState().tabs[TAB_ID]
    expect(stored?.lastExecutedUrlSecrets).toEqual(
      expect.arrayContaining(['AIzaSyParamsKey1', 'url-token-value-2', 'path-secret-value-3']),
    )
    // Every variable is kept by name, the ones not Secret-like too (`region` in the URL, `zone` in a Params row),
    // for one switched to Secret after the Send.
    expect(stored?.lastExecutedUrlVariables).toMatchObject({
      apiKey: 'AIzaSyParamsKey1',
      authToken: 'url-token-value-2',
      userSecret: 'path-secret-value-3',
      region: 'eu-west-1',
      zone: 'zone-42',
    })
  })

  it("masks the sent body's credential fields and credential-named variables in shared history, and sends them as typed (HIST-MASK-REQ)", async () => {
    let wireBody: unknown = null
    let historyBody: { request_body: string | null } | null = null
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        wireBody = await request.json()
        return HttpResponse.json({ ok: true })
      }),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        historyBody = (await request.json()) as { request_body: string | null }
        return HttpResponse.json({
          data: {
            id: 'hist-1', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'POST', url: TEST_URL,
            request_headers: {}, request_body: historyBody.request_body, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useUIStore.setState({
      sessionOverrides: { password: 'pw1', apiKey: 'live-api-key-9' },
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'email', value: 'ada@example.com', enabled: true },
          { id: 'r2', key: 'password', value: '{{password}}', enabled: true },
          { id: 'r3', key: 'note', value: 'key {{apiKey}}', enabled: true },
        ],
      },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001' }),
    )
    await act(async () => { await result.current.execute() })

    expect(wireBody).toEqual({ email: 'ada@example.com', password: 'pw1', note: 'key live-api-key-9' })
    await waitFor(() => expect(historyBody).not.toBeNull())
    expect(JSON.parse(historyBody!.request_body!)).toEqual({ email: 'ada@example.com', password: '[redacted]', note: 'key [redacted]' })
    // Save as Example masks the same values from the last-sent request.
    expect(useExecutionStore.getState().tabs[TAB_ID].lastExecutedBodySecrets).toEqual(['pw1', 'live-api-key-9'])
  })

  it("records a Form-data send's parts in shared history: Text values (credential-named ones masked), files by name and size", async () => {
    let historyBody: { request_body: string | null } | null = null
    server.use(
      http.post(TEST_URL, () => HttpResponse.json({ ok: true })),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        historyBody = (await request.json()) as { request_body: string | null }
        return HttpResponse.json({
          data: {
            id: 'hist-1', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'POST', url: TEST_URL,
            request_headers: {}, request_body: historyBody.request_body, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    setPickedFile('mp-file', new File(['12345'], 'face.png', { type: 'image/png' }))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'multipart' },
      multipartRows: {
        [TAB_ID]: [
          { id: 'mp-title', key: 'title', value: 'Holiday', enabled: true, kind: 'text' },
          { id: 'mp-pass', key: 'password', value: 'hunter2', enabled: true, kind: 'text' },
          { id: 'mp-file', key: 'face', value: '', enabled: true, kind: 'file', fileName: 'face.png', fileSize: 5 },
        ],
      },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001' }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(historyBody).not.toBeNull())
    expect(JSON.parse(historyBody!.request_body!)).toEqual([
      { key: 'title', type: 'text', value: 'Holiday' },
      { key: 'password', type: 'text', value: '[redacted]' },
      { key: 'face', type: 'file', file_name: 'face.png', size: 5 },
    ])
    expect(historyBody!.request_body).not.toContain('hunter2')
    clearPickedFiles()
  })

  it('masks again in shared history what a History tab typed over a [redacted] Form-data field (SEC-03)', async () => {
    let historyBody: { request_body: string | null } | null = null
    server.use(
      http.post(TEST_URL, () => HttpResponse.json({ ok: true })),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        historyBody = (await request.json()) as { request_body: string | null }
        return HttpResponse.json({
          data: {
            id: 'hist-2', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'POST', url: TEST_URL,
            request_headers: {}, request_body: historyBody.request_body, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useExecutionStore.getState().setRecordedEntry(TAB_ID, {
      id: 'hist-1', endpointName: null, endpointId: '01JRTESTENDPOINTID000001', method: 'POST', url: TEST_URL,
      status: 200, durationMs: 1, timestamp: '2026-01-01T00:00:00.000000Z',
      request: { method: 'POST', url: TEST_URL, headers: {}, body: null, multipart: [{ name: 'code', kind: 'text', value: '[redacted]' }] },
      response: { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 },
    })
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'multipart' },
      multipartRows: { [TAB_ID]: [{ id: 'mp-code', key: 'code', value: 'sk-live-12345678', enabled: true, kind: 'text' }] },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001', recorded: { authType: 'none', authConfig: null, auth: 'none' } }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(historyBody).not.toBeNull())
    expect(JSON.parse(historyBody!.request_body!)).toEqual([{ key: 'code', type: 'text', value: '[redacted]' }])
    expect(historyBody!.request_body).not.toContain('sk-live-12345678')
  })

  it("masks the sent URL's Secret variable values in shared history, sends them as typed, and leaves a short one visible (HIST-MASK-URL-SECRETS)", async () => {
    let wireUrl: string | null = null
    let historyUrl: string | null = null
    server.use(
      http.get(`${TEST_URL}/:key`, ({ request }) => {
        wireUrl = request.url
        return HttpResponse.json({ ok: true })
      }),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        const saved = (await request.json()) as { url: string }
        historyUrl = saved.url
        return HttpResponse.json({
          data: {
            id: 'hist-1', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'GET', url: saved.url,
            request_headers: {}, request_body: null, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useUIStore.setState({
      sessionOverrides: { apiKey: 'live-api-key-9', password: 'pw1' },
      requestDrafts: { [TAB_ID]: { method: 'GET', url: `${TEST_URL}/{{apiKey}}?sig=v1-{{apiKey}}&pin={{password}}`, headers: [], body: '' } },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001' }),
    )
    await act(async () => { await result.current.execute() })

    expect(wireUrl).toBe(`${TEST_URL}/live-api-key-9?sig=v1-live-api-key-9&pin=pw1`)
    await waitFor(() => expect(historyUrl).not.toBeNull())
    expect(historyUrl).toBe(`${TEST_URL}/[redacted]?sig=v1-[redacted]&pin=pw1`)
  })

  it('masks again in shared history what a History tab typed over a [redacted] path segment, and sends it as typed (HIST-MASK-URL-SECRETS)', async () => {
    let wireUrl: string | null = null
    let historyUrl: string | null = null
    server.use(
      http.get(`${TEST_URL}/:key/usage`, ({ request }) => {
        wireUrl = request.url
        return HttpResponse.json({ ok: true })
      }),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        const saved = (await request.json()) as { url: string }
        historyUrl = saved.url
        return HttpResponse.json({
          data: {
            id: 'hist-2', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'GET', url: saved.url,
            request_headers: {}, request_body: null, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useExecutionStore.getState().setRecordedEntry(TAB_ID, {
      id: 'hist-1', endpointName: null, endpointId: '01JRTESTENDPOINTID000001', method: 'GET', url: `${TEST_URL}/[redacted]/usage`,
      status: 200, durationMs: 1, timestamp: '2026-01-01T00:00:00.000000Z',
      request: { method: 'GET', url: `${TEST_URL}/[redacted]/usage`, headers: {}, body: null },
      response: { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 },
    })
    seedDraft({ url: `${TEST_URL}/new-key-123/usage` })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001', recorded: { authType: 'none', authConfig: null, auth: 'none' } }),
    )
    await act(async () => { await result.current.execute() })

    expect(wireUrl).toBe(`${TEST_URL}/new-key-123/usage`)
    await waitFor(() => expect(historyUrl).not.toBeNull())
    expect(historyUrl).toBe(`${TEST_URL}/[redacted]/usage`)
  })

  /** Sends a form body of `{{key}}` to TEST_URL in proj-1 and returns the request body History persisted. */
  async function sendSecretBodyAndReadHistory(key: string, waitFor_: (queryClient: QueryClient) => Promise<void>) {
    let historyBody: { request_body: string | null } | null = null
    server.use(
      http.post(TEST_URL, () => HttpResponse.json({ ok: true })),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        historyBody = (await request.json()) as { request_body: string | null }
        return HttpResponse.json({
          data: {
            id: 'hist-1', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'POST', url: TEST_URL,
            request_headers: {}, request_body: historyBody.request_body, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: { [TAB_ID]: [{ id: 'r1', key, value: `{{${key}}}`, enabled: true }] },
    })
    const { queryClient, result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001', projectId: 'proj-1' }),
    )
    await waitFor_(queryClient)
    await act(async () => { await result.current.execute() })
    await waitFor(() => expect(historyBody).not.toBeNull())
    return JSON.parse(historyBody!.request_body!) as Record<string, string>
  }

  it('masks the body value of a variable switched to Secret although its name looks harmless (VAR-SECRET-FLAG)', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('pin', '482913'), is_secret: true }] }),
      ),
    )
    activateEnvironment('env-1')

    const saved = await sendSecretBodyAndReadHistory('pin', (queryClient) =>
      waitFor(() => expect(queryClient.getQueryData(environmentVariableQueryKey('env-1'))).toBeDefined()))

    expect(saved).toEqual({ pin: '[redacted]' })
  })

  it("keeps a private override of a shared 'not secret' key masked in History: the editor's switch must not unmask your own copy (VAR-SECRET-FLAG)", async () => {
    seedGlobals([])
    setMockVariableOverrides('proj-1', [{ key: 'api_key', value: 'my-real-key-123' }])
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [{ ...makeProjectVar('api_key', 'public-sandbox-key'), is_secret: false }] }),
      ),
    )

    const saved = await sendSecretBodyAndReadHistory('api_key', async (queryClient) => {
      await waitFor(() => expect(queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      await waitFor(() => expect(queryClient.getQueryData(projectVariableQueryKey('proj-1'))).toBeDefined())
    })

    expect(saved).toEqual({ api_key: '[redacted]' })
  })

  it("masks the response's credentials in shared history: Set-Cookie, a token-named header, body tokens and an echoed credential (HIST-MASK)", async () => {
    let historyBody: { response_headers: Record<string, string>; response_body: string } | null = null
    server.use(
      http.get(TEST_URL, () => HttpResponse.json(
        { access_token: 'eyJ-live-access', user: { name: 'ada' }, echoed: 'Bearer secret-token' },
        { headers: { 'Set-Cookie': 'session=live-cookie', 'X-Auth-Token': 'live-header-token', 'X-Request-Id': 'req-1' } },
      )),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        historyBody = (await request.json()) as { response_headers: Record<string, string>; response_body: string }
        return HttpResponse.json({
          data: {
            id: 'hist-1', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'GET', url: TEST_URL,
            request_headers: {}, request_body: null, response_status_code: 200,
            response_headers: historyBody.response_headers, response_body: historyBody.response_body, duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer secret-token', enabled: true }],
          body: '',
        },
      },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { endpointId: '01JRTESTENDPOINTID000001' }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(historyBody).not.toBeNull())
    expect(historyBody!.response_headers['x-request-id']).toBe('req-1')
    expect(JSON.parse(historyBody!.response_body)).toEqual({ access_token: '[redacted]', user: { name: 'ada' }, echoed: '[redacted]' })
    expect(JSON.stringify(historyBody)).not.toMatch(/live-cookie|live-header-token|eyJ-live-access|secret-token/)
    // The response pane keeps what was received.
    expect(useExecutionStore.getState().tabs[TAB_ID].response?.body).toContain('eyJ-live-access')
  })

  it.each([
    ['header', { keyHeader: 'X-Key' }],
    ['query param', { keyLocation: 'query' as const, keyParamName: 'key' }],
  ])('redacts an API-key %s before persisting to shared history, but still dispatches the real key', async (_label, location) => {
    let wireUrl: string | null = null
    let wireKeyHeader: string | null = null
    let historyBody: { url: string; request_headers: Record<string, string> } | null = null
    server.use(
      http.get(/^https:\/\/api\.example\.com\/users/, ({ request }) => {
        wireUrl = request.url
        wireKeyHeader = request.headers.get('X-Key')
        return HttpResponse.json({})
      }),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
        historyBody = (await request.json()) as { url: string; request_headers: Record<string, string> }
        return HttpResponse.json({
          data: {
            id: 'hist-1', endpoint_id: '01JRTESTENDPOINTID000001', kind: 'request', method: 'GET', url: historyBody.url,
            request_headers: historyBody.request_headers, request_body: null, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )
    useUIStore.setState({
      sessionOverrides: { apiKey: 'real-key' },
      requestDrafts: { [TAB_ID]: { method: 'GET', url: 'https://api.example.com/users', headers: [], body: '' } },
    })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, {
        endpointId: '01JRTESTENDPOINTID000001',
        authType: 'api_key',
        authConfig: { type: 'api_key', keyVariable: 'apiKey', ...location },
      }),
    )
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(historyBody).not.toBeNull())
    if ('keyHeader' in location) {
      expect(wireKeyHeader).toBe('real-key')
      expect(historyBody!.request_headers['X-Key']).toBe('[redacted]')
    } else {
      expect(wireUrl).toContain('key=real-key')
      expect(historyBody!.url).toBe('https://api.example.com/users?key=[redacted]')
    }
    expect(JSON.stringify(historyBody)).not.toContain('real-key')
  })

  it("returns the credential names to mask: the inherited login's for 'inherit', even with the Base URL toggled off", async () => {
    mockInheritedLogin({ auth_type: 'api_key', auth_config: { type: 'api_key', keyHeader: 'X-Proj-Key' } })
    seedDraft()
    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, {
        authType: 'inherit',
        baseUrlDisabled: true,
        projectId: 'proj-1',
      }),
    )
    await waitFor(() => expect(result.current.credentialKeys).toEqual({ headers: ['X-Proj-Key'], query: [] }))
  })

  it('stores null endpointId when option is not provided', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useJournalStore.getState().entries[0].endpointId).toBeNull()
  })

  // ── Auth injection ─────────────────────────────────────────────────────────

  it('injects Authorization: Bearer header when authType=bearer and token variable exists', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'token', value: 'my-secret-token' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'bearer' }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer my-secret-token')
  })

  it("injects Authorization header when authType=inherit, using the area's active login", async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    mockInheritedLogin({ auth_type: 'bearer', auth_config: { type: 'bearer', token: 'inherited-token' } })
    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'inherit', projectId: 'proj-1' }),
    )
    await waitForAuthAreas(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer inherited-token')
  })

  it('does not inject an Authorization header when authType=inherit and the project has no default auth', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'token', value: 'unrelated-token' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'inherit' }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBeNull()
  })

  it('uses custom tokenVariable from authConfig when provided', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'access_token', value: 'custom-tok' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, {
        authType: 'bearer',
        authConfig: { type: 'bearer', tokenVariable: 'access_token' },
      }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer custom-tok')
  })

  // ── Type-less auth_config (audit F-A8) ────────────────────────────────────
  // A previous version of this hook inlined its own auth resolver and used
  // `effectiveConfig ?? { type: effectiveType }` — when a config object existed but
  // had no `type` of its own (e.g. every Postman-imported bearer endpoint), it was
  // used as-is with `config.type === undefined`, silently sending no Authorization
  // header. Now routed through the shared `resolveRequestAuthHeaders`, which always
  // forces `type` onto the resolved config.

  it('still injects auth when authConfig is present but missing its own type field', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'token', value: 'my-token' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'bearer', authConfig: { token: 'my-token' } as never }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer my-token')
  })

  // ── Query-param API key auth (audit F-A3) ─────────────────────────────────

  it('appends a query-param API key to the resolved URL instead of a header', async () => {
    let capturedUrl = ''
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'api_key', value: 'secret-key' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, {
        authType: 'api_key',
        authConfig: { type: 'api_key', keyLocation: 'query' },
      }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe(`${TEST_URL}?api_key=secret-key`)
  })

  it('does not inject auth when authType=none', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'token', value: 'should-not-appear' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'none' }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBeNull()
  })

  it('skips auto-injection when an Authorization header already exists in the draft', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'token', value: 'injected-token' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer draft-token', enabled: true }],
          body: '',
        },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'bearer' }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer draft-token')
  })

  // ── Re-entrant guard ──────────────────────────────────────────────────────

  it('ignores a second execute() while the first is in flight', async () => {
    let callCount = 0
    let resolveRequest!: (r: Response) => void
    server.use(
      http.get(TEST_URL, () => {
        callCount++
        return new Promise<Response>((resolve) => { resolveRequest = resolve })
      }),
    )

    seedDraft()
    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))

    act(() => { void result.current.execute() })
    await waitFor(() => expect(result.current.isLoading).toBe(true))

    await act(async () => { await result.current.execute() })
    expect(callCount).toBe(1)

    resolveRequest(HttpResponse.json({ done: true }) as unknown as Response)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
  })

  // ── No-op when no draft ───────────────────────────────────────────────────

  it('does not execute when no draft exists for the tabId', async () => {
    let called = false
    server.use(http.get(TEST_URL, () => { called = true; return HttpResponse.json({}) }))

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(called).toBe(false)
    expect(useJournalStore.getState().entries).toHaveLength(0)
  })

  // ── Base URL + path assembly ────────────────────────────────────────────────
  //
  // The sent URL must match what URLBar previews (Phase 5.11 Finding 2.1): both now go
  // through the same `combineBaseAndPath` helper in `@/lib/urlUtils`, so an overlapping
  // base-path segment is deduped on the wire, not just in the preview.

  it('dedupes an overlapping base-path segment in the sent URL (RX regression)', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://rx-dev.isupply.tech/isupply-development/api/v1/dashboard', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/isupply-development/api/v1/dashboard' })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://rx-dev.isupply.tech/isupply-development/api/' }),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://rx-dev.isupply.tech/isupply-development/api/v1/dashboard')
  })

  it('concatenates base URL and path normally when there is no overlap', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://api.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/items' })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://api.example.com' }),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://api.example.com/items')
  })

  it('interpolates a {{variable}} segment embedded in project.base_url at send time', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('env', 'staging')] }),
      ),
      http.get('https://staging.isupply.tech/isupply-development/api/v1/dashboard', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/isupply-development/api/v1/dashboard' })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://{{env}}.isupply.tech/isupply-development/api/' }),
    )
    await waitFor(() => {
      const d = queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey('env-1'))
      expect(d?.length).toBeGreaterThan(0)
    })

    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://staging.isupply.tech/isupply-development/api/v1/dashboard')
  })

  it('blocks send instead of firing when an unresolved {{variable}} segment remains in project.base_url (2026-08-17 audit §2.5)', async () => {
    let dispatched = false
    server.use(
      // Literal `{{`/`}}` can't be expressed as an MSW string route pattern (path-to-regexp
      // treats `{`/`}` as its own optional-group syntax) — match with a RegExp instead.
      http.get(/^https:\/\/\{\{env}}\.isupply\.tech\/items$/, () => {
        dispatched = true
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/items' })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://{{env}}.isupply.tech' }),
    )
    await act(async () => { await result.current.execute() })

    expect(dispatched).toBe(false)
    expect(result.current.status).toBe('error')
    expect(useExecutionStore.getState().tabs[TAB_ID].error).toContain('{{env}}')
  })

  it('blocks send with an actionable message when the URL is only a path and no Base URL is set', async () => {
    let dispatched = false
    server.use(
      http.get(/.*\/health$/, () => {
        dispatched = true
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/health' })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID, { projectBaseUrl: '' }))
    await act(async () => { await result.current.execute() })

    expect(dispatched).toBe(false)
    expect(result.current.status).toBe('error')
    const message = useExecutionStore.getState().tabs[TAB_ID].error
    expect(message).toContain('no host')
    expect(message).toContain('/health')
    expect(message).toContain('Set a Base URL in Project Settings')
  })

  it('flags a failed dispatch as an error after the Send, with the URL just sent, so the error view can show it', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.error()))
    seedDraft()

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const tab = useExecutionStore.getState().tabs[TAB_ID]
    expect(tab.status).toBe('error')
    expect(tab.errorAfterSend).toBe(true)
    expect(tab.lastExecutedRequest?.url).toBe(TEST_URL)
  })

  it('does not flag an error raised before the dispatch, so an earlier Send\'s URL is not shown with it', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()
    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })
    expect(useExecutionStore.getState().tabs[TAB_ID].status).toBe('success')

    // A path with no Base URL is blocked before anything is sent.
    act(() => { seedDraft({ url: '/health' }) })
    await act(async () => { await result.current.execute() })

    const tab = useExecutionStore.getState().tabs[TAB_ID]
    expect(tab.status).toBe('error')
    expect(tab.errorAfterSend).toBe(false)
    expect(tab.lastExecutedRequest?.url).toBe(TEST_URL)
  })

  it('sends an empty query parameter with its contract sample, and leaves the draft empty', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://api.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: 'https://api.example.com/items?per_page=' })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: '', querySamples: new Map([['per_page', '15']]) }),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://api.example.com/items?per_page=15')
    expect(useUIStore.getState().requestDrafts[TAB_ID]?.url).toBe('https://api.example.com/items?per_page=')
  })

  it('still sends a typed full URL when no Base URL is set', async () => {
    let called = false
    server.use(
      http.get('https://api.example.com/health', () => {
        called = true
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: 'https://api.example.com/health' })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID, { projectBaseUrl: '' }))
    await act(async () => { await result.current.execute() })

    expect(called).toBe(true)
    expect(result.current.status).toBe('success')
  })

  it('still sends a path once a Base URL is set', async () => {
    let called = false
    server.use(
      http.get('https://api.example.com/health', () => {
        called = true
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/health' })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://api.example.com' }),
    )
    await act(async () => { await result.current.execute() })

    expect(called).toBe(true)
    expect(result.current.status).toBe('success')
  })

  it('blocks send instead of firing when the URL contains a bare {pathParam} (single-brace) token', async () => {
    let dispatched = false
    server.use(
      http.get('https://api.example.com/users/:id', () => {
        dispatched = true
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: 'https://api.example.com/users/{id}' })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    // Caught by the broader `unresolvedVariables` pre-flight guard (2026-08-20 UX audit
    // §19-4) before ever reaching the narrower `describeUnresolvedUrl`/setError path this
    // test used to exercise — so it blocks silently (no error status) instead.
    expect(result.current.unresolvedVariables).toContain('{id}')
    await act(async () => { await result.current.execute() })

    expect(dispatched).toBe(false)
    expect(result.current.status).toBe('idle')
  })

  // ── Pre-flight refusal for single-request Send (2026-08-20 UX audit §19-4) ────

  it('exposes every unresolved {{variable}} across URL, body, and headers via unresolvedVariables', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'POST',
          url: '{{host}}/items',
          headers: [{ id: 'h1', key: 'X-Token', value: '{{authToken}}', enabled: true }],
          body: '{"id":"{{itemId}}"}',
        },
      },
      bodyModes: { [TAB_ID]: 'raw' },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))

    expect(result.current.unresolvedVariables.sort()).toEqual(['authToken', 'host', 'itemId'])
  })

  it('is empty when every variable resolves', () => {
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))

    expect(result.current.unresolvedVariables).toEqual([])
  })

  it('blocks send without dispatching when the body has an unresolved {{variable}} the URL does not', async () => {
    let dispatched = false
    server.use(
      http.post(TEST_URL, () => {
        dispatched = true
        return HttpResponse.json({})
      }),
    )
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '{"token":"{{missingToken}}"}' },
      },
      bodyModes: { [TAB_ID]: 'raw' },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(dispatched).toBe(false)
    expect(result.current.status).toBe('idle')
  })

  // `baseUrl` is reserved (2026-09-12) — a different host per environment via this key
  // is no longer a supported concept (it made the Variables panel's Base URL field and
  // Project Settings' Base URL field look like two independent values). An environment
  // `baseUrl` variable row is filtered out at the read layer, so it can never fill a
  // `{{baseUrl}}` placeholder or override project.base_url — only a session override or
  // a Global variable still can (see `lib/interpolation.ts`'s `BaseUrlSource`).
  it('never lets an env `baseUrl` variable fill a `{{baseUrl}}` placeholder inside project.base_url', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('baseUrl', 'rx-stg.isupply.tech')] }),
      ),
      // The literal, unresolved `{{baseUrl}}` template blocks Send entirely (unresolved
      // `{{variable}}` pre-flight check) — asserting the login endpoint is never hit is
      // the correct way to show the env variable never won.
      http.post(/^https:\/\/\{\{baseUrl}}\/isupply-staging\/api\/v1\/auth\/login$/, ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ method: 'POST', url: '/api/v1/auth/login' })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://{{baseUrl}}/isupply-staging/' }),
    )
    await waitFor(() => {
      const d = queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey('env-1'))
      // The row exists server-side but is filtered out of the client's read — length 0.
      expect(d).toBeDefined()
    })

    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBeNull()
    expect(result.current.status).toBe('error')
  })

  it('never falls back to an env `baseUrl` variable as the full base when project.base_url is unset', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('baseUrl', 'https://env.example.com')] }),
      ),
      http.get('https://env.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: '/items' })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: '' }),
    )
    await waitFor(() => {
      const d = queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey('env-1'))
      expect(d).toBeDefined()
    })

    await act(async () => { await result.current.execute() })

    // No base URL resolves at all (project.base_url is unset and the env variable is
    // reserved/ignored) — the bare path is sent as-is, never hitting env.example.com.
    expect(capturedUrl).toBeNull()
  })

  it('still lets a Global `baseUrl` variable fill a `{{baseUrl}}` placeholder inside project.base_url', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.post('https://rx-stg.isupply.tech/isupply-staging/api/v1/auth/login', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ method: 'POST', url: '/api/v1/auth/login' })
    seedGlobals([{ key: 'baseUrl', value: 'rx-stg.isupply.tech' }])
    useUIStore.setState({
    })

    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://{{baseUrl}}/isupply-staging/' }),
    )
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://rx-stg.isupply.tech/isupply-staging/api/v1/auth/login')
  })

  // ── Base URL toggle (URLBar's Base URL chip switched off) ─────────────────

  it('sends the url exactly as typed, with no Base URL prefixed, when baseUrlDisabled is true', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://other-host.example.com/v1/users', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )
    seedDraft({ url: 'https://other-host.example.com/v1/users' })

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://api.example.com', baseUrlDisabled: true }),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://other-host.example.com/v1/users')
  })

  it('sends no Authorization header when baseUrlDisabled is true, even though authType=bearer', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, {
        authType: 'bearer',
        authConfig: { type: 'bearer', token: 'secret' },
        baseUrlDisabled: true,
      }),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBeNull()
  })

  it('sends no Authorization header when baseUrlDisabled is true, even for authType=inherit with a project default', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )
    seedDraft()

    mockInheritedLogin({ auth_type: 'bearer', auth_config: { type: 'bearer', token: 'project-secret' } })
    const { result, queryClient } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'inherit', baseUrlDisabled: true, projectId: 'proj-1' }),
    )
    await waitForAuthAreas(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBeNull()
  })

  // ── Scope resolution: env → project → global ──────────────────────────────
  //
  // Variable data now lives in TanStack Query (server state). Tests pre-populate
  // the query cache via queryClient.setQueryData before calling execute().

  it('resolves a URL variable from the active environment scope', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('base_url', 'https://env.example.com')] }),
      ),
      http.get('https://env.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'base_url', value: 'https://global.example.com' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
    })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await waitFor(() => {
      const d = queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey('env-1'))
      expect(d?.length).toBeGreaterThan(0)
    })

    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://env.example.com/items')
  })

  it('falls through to project scope when env does not define the variable', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('base_url', 'https://proj.example.com')] }),
      ),
      http.get('https://proj.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'base_url', value: 'https://global.example.com' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      selectedProjectId: 'proj-1',
      activeEnvironmentId: 'env-1',
    })

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await waitFor(() => {
      const d = queryClient.getQueryData<ProjectVariable[]>(projectVariableQueryKey('proj-1'))
      expect(d?.length).toBeGreaterThan(0)
    })

    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://proj.example.com/items')
  })

  it('falls through to global scope when env and project do not define the variable', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://global.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'base_url', value: 'https://global.example.com' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      selectedProjectId: 'proj-1',
      activeEnvironmentId: 'env-1',
    })

    // Both env-1 and proj-1 variable lists are empty (default MSW handlers serve [])
    // so the hook falls through to the global scope
    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://global.example.com/items')
  })

  it('env variable masks the same key at project and global scope', async () => {
    let capturedHeader: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('region', 'proj-eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('region', 'env-ap')] }),
      ),
      http.get(TEST_URL, ({ request }) => {
        capturedHeader = request.headers.get('X-Region')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'region', value: 'global-us' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'X-Region', value: '{{region}}', enabled: true }],
          body: '',
        },
      },
    })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await waitFor(() => {
      const d = queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey('env-1'))
      expect(d?.length).toBeGreaterThan(0)
    })

    await act(async () => { await result.current.execute() })

    expect(capturedHeader).toBe('env-ap')
  })

  it('an empty environment value falls back to the project variable of the same key', async () => {
    let capturedHeader: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('token', 'proj-token')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('token', null)] }),
      ),
      http.get(TEST_URL, ({ request }) => {
        capturedHeader = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer {{token}}', enabled: true }],
          body: '',
        },
      },
    })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitFor(() => {
      const d = queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey('env-1'))
      expect(d?.length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(queryClient.getQueryData(projectVariableQueryKey('proj-1'))).toBeDefined()
    })

    await act(async () => { await result.current.execute() })

    expect(capturedHeader).toBe('Bearer proj-token')
  })

  it('uses global scope when no active environment is set', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://global.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'base_url', value: 'https://global.example.com' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      activeEnvironmentId: null,
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://global.example.com/items')
  })

  // ── Chain rule extractions ────────────────────────────────────────────────

  it('writes an extracted value to the global scope after execution', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ data: { token: 'abc123' } })))
    seedGlobals([])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'data.token', variableKey: 'auth_token', scope: 'global' }],
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    await waitFor(() =>
      expect(mockGlobalVariables.find((v) => v.key === 'auth_token')?.value).toBe('abc123'),
    )
  })

  it('extracts an id past 2^53 with its exact digits', async () => {
    server.use(http.get(TEST_URL, () => new HttpResponse('{"id":9007199254740993}', { headers: { 'Content-Type': 'application/json' } })))
    seedGlobals([])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: { [TAB_ID]: [{ id: 'r1', jsonPath: 'id', variableKey: 'last_id', scope: 'global' }] },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(mockGlobalVariables.find((v) => v.key === 'last_id')?.value).toBe('9007199254740993'))
  })

  it('updates an existing global variable rather than creating a duplicate', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ token: 'new-value' })))
    seedGlobals([{ key: 'auth_token', value: 'old-value' }])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'token', variableKey: 'auth_token', scope: 'global' }],
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(mockGlobalVariables[0]?.value).toBe('new-value'))
    expect(mockGlobalVariables).toHaveLength(1)
  })

  it('writes an extracted value to the active environment scope', async () => {
    let capturedPayload: { key: string; value: string } | null = null
    server.use(
      http.get(TEST_URL, () => HttpResponse.json({ access_token: 'env-token' })),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedPayload = (await request.json()) as { key: string; value: string }
        return HttpResponse.json({
          data: { id: 'new-ev', environment_id: 'env-1', key: capturedPayload.key, value: capturedPayload.value, created_at: '', updated_at: '' },
        }, { status: 201 })
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'access_token', variableKey: 'token', scope: 'env' }],
      },
    })
    activateEnvironment('env-1')

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(capturedPayload).not.toBeNull())
    expect(capturedPayload!.key).toBe('token')
    expect(capturedPayload!.value).toBe('env-token')
  })

  it('writes an extracted value to the project scope', async () => {
    let capturedPayload: { key: string; value: string } | null = null
    server.use(
      http.get(TEST_URL, () => HttpResponse.json({ key: 'proj-val' })),
      http.post(`${API}/projects/proj-1/variables`, async ({ request }) => {
        capturedPayload = (await request.json()) as { key: string; value: string }
        return HttpResponse.json({
          data: { id: 'new-pv', project_id: 'proj-1', key: capturedPayload.key, value: capturedPayload.value, created_at: '', updated_at: '' },
        }, { status: 201 })
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      selectedProjectId: 'proj-1',
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'key', variableKey: 'proj_var', scope: 'project' }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(capturedPayload).not.toBeNull())
    expect(capturedPayload!.key).toBe('proj_var')
    expect(capturedPayload!.value).toBe('proj-val')
  })

  it('skips a rule when the JSON path does not resolve', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ other: 'value' })))
    seedGlobals([])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'missing.path', variableKey: 'x', scope: 'global' }],
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(queryClient.isMutating()).toBe(0)
    expect(mockGlobalVariables).toHaveLength(0)
  })

  it('skips all rules when the response body is not valid JSON', async () => {
    server.use(http.get(TEST_URL, () => new HttpResponse('not json', { status: 200 })))
    seedGlobals([])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'a', variableKey: 'x', scope: 'global' }],
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(queryClient.isMutating()).toBe(0)
    expect(mockGlobalVariables).toHaveLength(0)
  })

  it('skips a rule with a blank JSON path', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ a: 'v' })))
    seedGlobals([])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: '   ', variableKey: 'x', scope: 'global' }],
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(queryClient.isMutating()).toBe(0)
    expect(mockGlobalVariables).toHaveLength(0)
  })

  it('skips a rule with a blank variable key', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ a: 'v' })))
    seedGlobals([])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'a', variableKey: '', scope: 'global' }],
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(queryClient.isMutating()).toBe(0)
    expect(mockGlobalVariables).toHaveLength(0)
  })

  it('skips project-scoped rule when no selectedProjectId is set', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ t: 'val' })))
    let projectVarApiCalled = false
    server.use(
      http.post(`${API}/projects/:id/variables`, () => {
        projectVarApiCalled = true
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      selectedProjectId: null,
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 't', variableKey: 'proj_var', scope: 'project' }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(projectVarApiCalled).toBe(false)
    expect(result.current.status).toBe('success')
  })

  it('skips env-scoped rule when no active environment is set', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ t: 'val' })))
    let envVarApiCalled = false
    server.use(
      http.post(`${API}/environments/:id/variables`, () => {
        envVarApiCalled = true
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      activeEnvironmentId: null,
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 't', variableKey: 'x', scope: 'env' }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(envVarApiCalled).toBe(false)
    expect(result.current.status).toBe('success')
  })

  // ── Form body mode ────────────────────────────────────────────────────────

  it('sends enabled form rows as serialized JSON when bodyMode is form', async () => {
    let capturedBody: unknown = undefined
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'email', value: 'user@example.com', enabled: true },
          { id: 'r2', key: 'role', value: 'admin', enabled: true },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toEqual({ email: 'user@example.com', role: 'admin' })
  })

  it('excludes disabled form rows from the serialized body', async () => {
    let capturedBody: unknown = undefined
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'email', value: 'user@example.com', enabled: true },
          { id: 'r2', key: 'secret', value: 'hidden', enabled: false },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toEqual({ email: 'user@example.com' })
  })

  it('excludes form rows with empty keys from the serialized body', async () => {
    let capturedBody: unknown = undefined
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'name', value: 'Alice', enabled: true },
          { id: 'r2', key: '', value: 'orphan', enabled: true },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toEqual({ name: 'Alice' })
  })

  it('sends no body when all form rows are disabled', async () => {
    let requestBodySent = false
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        const text = await request.text()
        requestBodySent = text.trim().length > 0
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'email', value: 'test@example.com', enabled: false },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(requestBodySent).toBe(false)
  })

  it('sets Content-Type: application/json when form mode has enabled rows', async () => {
    let capturedContentType: string | null = null
    server.use(
      http.post(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('Content-Type')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'form' },
      formRows: {
        [TAB_ID]: [{ id: 'r1', key: 'foo', value: 'bar', enabled: true }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedContentType).toBe('application/json')
  })

  // ── Urlencoded body mode ──────────────────────────────────────────────────

  it('sends enabled urlencoded rows as a key=value&... string when bodyMode is urlencoded', async () => {
    let capturedBody = ''
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.text()
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      urlencodedRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'grant_type', value: 'client_credentials', enabled: true },
          { id: 'r2', key: 'client_id', value: 'abc 123', enabled: true },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toBe('grant_type=client_credentials&client_id=abc%20123')
  })

  it('excludes disabled urlencoded rows from the serialized body', async () => {
    let capturedBody = ''
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.text()
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      urlencodedRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'grant_type', value: 'client_credentials', enabled: true },
          { id: 'r2', key: 'client_secret', value: 'hidden', enabled: false },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toBe('grant_type=client_credentials')
  })

  it('sends no body when all urlencoded rows are disabled', async () => {
    let requestBodySent = false
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        const text = await request.text()
        requestBodySent = text.trim().length > 0
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      urlencodedRows: {
        [TAB_ID]: [{ id: 'r1', key: 'grant_type', value: 'client_credentials', enabled: false }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(requestBodySent).toBe(false)
  })

  it('resolves {{variables}} in urlencoded rows before encoding them', async () => {
    let capturedBody = ''
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.text()
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      sessionOverrides: { user: 'ann@example.com', field: 'remember' },
      urlencodedRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'username', value: '{{user}}', enabled: true },
          { id: 'r2', key: '{{field}}', value: 'yes & no', enabled: true },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    expect(result.current.unresolvedVariables).toEqual([])
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toBe('username=ann%40example.com&remember=yes%20%26%20no')
  })

  it('reports a {{variable}} an urlencoded row leaves unresolved, and sends nothing', async () => {
    let sent = false
    server.use(
      http.post(TEST_URL, () => {
        sent = true
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      urlencodedRows: {
        [TAB_ID]: [
          { id: 'r1', key: 'username', value: '{{user}}', enabled: true },
          { id: 'r2', key: 'password', value: '{{pass}}', enabled: true },
        ],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    expect(result.current.unresolvedVariables.sort()).toEqual(['pass', 'user'])
    await act(async () => { await result.current.execute() })

    expect(sent).toBe(false)
  })

  it('sets Content-Type: application/x-www-form-urlencoded when urlencoded mode has enabled rows', async () => {
    let capturedContentType: string | null = null
    server.use(
      http.post(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('Content-Type')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      urlencodedRows: {
        [TAB_ID]: [{ id: 'r1', key: 'foo', value: 'bar', enabled: true }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedContentType).toBe('application/x-www-form-urlencoded')
  })

  it('an explicit Content-Type header still wins over the urlencoded default', async () => {
    let capturedContentType: string | null = null
    server.use(
      http.post(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('Content-Type')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'POST',
          url: TEST_URL,
          headers: [{ id: 'ct', key: 'Content-Type', value: 'application/x-www-form-urlencoded; charset=utf-8', enabled: true }],
          body: '',
        },
      },
      bodyModes: { [TAB_ID]: 'urlencoded' },
      urlencodedRows: {
        [TAB_ID]: [{ id: 'r1', key: 'foo', value: 'bar', enabled: true }],
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedContentType).toBe('application/x-www-form-urlencoded; charset=utf-8')
  })

  // ── Project default header de-duplication (Phase 6.2 P0-2) ────────────────

  it('sends a project default header only once even when the project has two rows differing only by key case', async () => {
    let capturedContentType: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'Content-Type', value: 'application/json', order: 0 },
          { id: 'dh2', project_id: 'proj-1', key: 'content-type', value: 'application/json', order: 1 },
        ] }),
      ),
      http.get(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('content-type')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      selectedProjectId: 'proj-1',
    })

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedContentType).toBe('application/json')
  })

  // ── Case-mismatched header override, not merge (audit F-H1) ────────────────
  // The Fetch `Headers` constructor (and Guzzle's PSR-7 equivalent on the proxy path)
  // merges two same-normalized-but-different-case keys from a plain object into one
  // comma-joined wire value instead of the later write overriding the earlier one — so
  // this must be prevented before the headers object ever reaches `Headers`/`fetch`.

  it('overrides the auto-set Content-Type instead of merging when the user types a lowercase content-type header', async () => {
    let capturedContentType: string | null = null
    let headerCount = 0
    server.use(
      http.post(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('content-type')
        headerCount = [...request.headers.keys()].filter((k) => k === 'content-type').length
        return HttpResponse.json({})
      }),
    )
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'POST',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'content-type', value: 'application/xml', enabled: true }],
          body: '<root/>',
        },
      },
    })

    const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedContentType).toBe('application/xml')
    expect(headerCount).toBe(1)
  })

  it('overrides the auto-set Content-Type with a project default of the same name in a different case, instead of merging both onto the wire', async () => {
    let capturedContentType: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'content-type', value: 'application/vnd.custom+json', order: 0 },
        ] }),
      ),
      http.post(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('content-type')
        return HttpResponse.json({})
      }),
    )
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '{"a":1}' } },
      selectedProjectId: 'proj-1',
    })

    const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedContentType).toBe('application/vnd.custom+json')
  })

  // ── Auth wins over a colliding project default header (audit F-A4) ────────
  // A project default header sharing the auth-derived header's key (most commonly a
  // literal `Authorization` default pasted from a copied fetch request) must not
  // silently overwrite the endpoint's own auth on the wire.

  it('does not let a project default Authorization header override the endpoint auth on the wire', async () => {
    let capturedAuth: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'authorization', value: 'Basic PROJECTDEFAULT', order: 0 },
        ] }),
      ),
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        return HttpResponse.json({})
      }),
    )

    seedGlobals([{ key: 'token', value: 'ENDPOINTBEARER' }])
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      selectedProjectId: 'proj-1',
    })

    const { queryClient, result } = renderHookWithProviders(() =>
      useExecuteRequest(TAB_ID, { authType: 'bearer' }),
    )
    await waitForGlobals(queryClient)
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer ENDPOINTBEARER')
  })

  // ── buildRequestPreview (audit F-B4) ───────────────────────────────────────
  // "Copy/Preview/Edit as cURL" before the first Send builds its fallback request from
  // this — it must match what execute() would actually dispatch (same auth, headers,
  // and base-URL resolution), not a separate, divergent reimplementation.

  describe('buildRequestPreview', () => {
    it('returns null before the draft has initialized', () => {
      const { result } = renderHookWithProviders(() => useExecuteRequest('tab-never-seeded'))
      expect(result.current.buildRequestPreview()).toBeNull()
    })

    it('interpolates the project base URL and combines it with the draft path, without dispatching', async () => {
      let dispatched = false
      server.use(
        http.get('https://rx-stg.isupply.tech/isupply-staging/items', () => {
          dispatched = true
          return HttpResponse.json({})
        }),
      )
      seedDraft({ url: '/items' })

      const { result } = renderHookWithProviders(() =>
        useExecuteRequest(TAB_ID, { projectBaseUrl: 'https://rx-stg.isupply.tech/isupply-staging/' }),
      )

      const preview = result.current.buildRequestPreview()
      expect(preview?.request.url).toBe('https://rx-stg.isupply.tech/isupply-staging/items')
      expect(dispatched).toBe(false)
    })

    it('includes the resolved Authorization header, same as execute() would send', async () => {
      seedGlobals([{ key: 'token', value: 'preview-token' }])
      useUIStore.setState({
        requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      })

      const { result, queryClient } = renderHookWithProviders(() =>
        useExecuteRequest(TAB_ID, { authType: 'bearer' }),
      )
      await waitForGlobals(queryClient)

      const preview = result.current.buildRequestPreview()
      expect(preview?.request.headers.Authorization).toBe('Bearer preview-token')
    })

    it('merges in project default headers, same as execute() would send', async () => {
      server.use(
        http.get(`${API}/projects/proj-1/default-headers`, () =>
          HttpResponse.json({ data: [
            { id: 'dh1', project_id: 'proj-1', key: 'X-Team', value: 'platform', order: 0 },
          ] }),
        ),
      )
      useUIStore.setState({
        requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
        selectedProjectId: 'proj-1',
      })

      const { queryClient, result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))
      await waitFor(() =>
        expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
      )

      const preview = result.current.buildRequestPreview()
      expect(preview?.request.headers['X-Team']).toBe('platform')
    })

    it('returns the live form body, matching what execute() would send', () => {
      useUIStore.setState({
        requestDrafts: { [TAB_ID]: { method: 'POST', url: TEST_URL, headers: [], body: '' } },
        bodyModes: { [TAB_ID]: 'form' },
        formRows: { [TAB_ID]: [{ id: 'r1', key: 'name', value: 'coupon', enabled: true }] },
      })

      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID))

      const preview = result.current.buildRequestPreview()
      expect(preview?.request.body).toBe(JSON.stringify({ name: 'coupon' }))
      expect(preview?.request.headers['Content-Type']).toBe('application/json')
    })
  })

  // ── Login Token Automation: auto-refresh-if-empty, retry-once-on-401 ────────

  describe('Login Token Automation integration', () => {
    // The auth areas the Send logs in with are an account-scoped endpoint; they need a signed-in user.
    beforeEach(() => {
      useAuthStore.setState({ token: mockToken, user: mockUser })
    })

    const LOGIN_URL = 'https://api.example.com/login'
    const loginEndpoint = {
      id: 'endpoint-login',
      project_id: 'proj-1',
      folder_id: null,
      order: 0,
      resource_id: null,
      request_schema_id: null,
      method: 'POST' as const,
      path: LOGIN_URL,
      name: 'Login',
      description: null,
      auth_type: 'none' as const,
      auth_config: null,
      query_params: null,
      headers: null,
      body: null,
      body_mode: null,
      path_params: null,
      created_at: '',
      updated_at: '',
    }

    function mockLoginAutomation(options: { envVars?: EnvironmentVariable[] } = {}) {
      server.use(
        http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [loginEndpoint] })),
        authAreasHandler('proj-1', [makeAuthArea('proj-1', {
          logins: [makeAuthLogin('proj-1', {
            login_endpoint_id: loginEndpoint.id,
            token_path: 'token',
            username: 'alice',
            password: 'secret',
            token_variable_key: 'access_token',
          })],
        })]),
        http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: options.envVars ?? [] })),
        http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
          const body = (await request.json()) as { key: string; value: string }
          return HttpResponse.json({ data: makeEnvVar(body.key, body.value) }, { status: 201 })
        }),
        http.put(`${API}/environment-variables/:id`, async ({ params, request }) => {
          const body = (await request.json()) as { value: string }
          const existing = options.envVars?.find((v) => v.id === params.id)
          return HttpResponse.json({ data: makeEnvVar(existing?.key ?? 'access_token', body.value) })
        }),
        http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      )
    }

    async function renderReady(options: Parameters<typeof useExecuteRequest>[1] = {}) {
      const rendered = renderHookWithProviders(() =>
        useExecuteRequest(TAB_ID, { authType: 'bearer', authConfig: { type: 'bearer', token: '{{access_token}}' } as never, projectId: 'proj-1', ...options }),
      )
      // The login Send logs in with comes from the project's auth areas (ADR 039).
      await waitForAuthAreas(rendered.queryClient)
      return rendered
    }

    it('refreshes the token before the first send when it is currently empty, then sends with it', async () => {
      let capturedAuth: string | null = null
      server.use(
        http.post(LOGIN_URL, () => HttpResponse.json({ token: 'fresh-token' })),
        http.get(TEST_URL, ({ request }) => {
          capturedAuth = request.headers.get('Authorization')
          return HttpResponse.json({ ok: true })
        }),
      )
      mockLoginAutomation({ envVars: [] })
      seedDraft()
      activateEnvironment('env-1')

      const { queryClient, result } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())

      await act(async () => { await result.current.execute() })

      expect(capturedAuth).toBe('Bearer fresh-token')
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
    })

    it("logs in for a token variable that doesn't exist yet, and says so when that login fails, sending nothing", async () => {
      let sent = 0
      server.use(
        http.post(LOGIN_URL, () => HttpResponse.json({ message: 'bad' }, { status: 422 })),
        http.get(TEST_URL, () => { sent++; return HttpResponse.json({ ok: true }) }),
      )
      mockLoginAutomation({ envVars: [] })
      seedDraft()
      activateEnvironment('env-1')

      const { queryClient, result } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
      // The login's token variable doesn't block Send: Send logs in for it.
      expect(result.current.unresolvedVariables).toEqual([])

      await act(async () => { await result.current.execute() })

      expect(sent).toBe(0)
      expect(useExecutionStore.getState().tabs[TAB_ID].error).toBe(
        "Login Token Automation couldn't get a token for {{access_token}}: Login request failed (422): bad",
      )
    })

    it('sends nothing when the login fails for a token variable that exists but is empty, and logs in only once', async () => {
      let sent = 0
      let loginCalls = 0
      server.use(
        http.post(LOGIN_URL, () => { loginCalls++; return HttpResponse.json({ message: 'Invalid credentials' }, { status: 401 }) }),
        http.get(TEST_URL, () => { sent++; return HttpResponse.json({ ok: true }) }),
      )
      mockLoginAutomation({ envVars: [makeEnvVar('access_token', '')] })
      seedDraft()
      activateEnvironment('env-1')

      const { queryClient, result } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
      await act(async () => { await result.current.execute() })

      expect(sent).toBe(0)
      expect(loginCalls).toBe(1)
      expect(useExecutionStore.getState().tabs[TAB_ID].error).toBe(
        "Login Token Automation couldn't get a token for {{access_token}}: Login request failed (401): Invalid credentials",
      )
    })

    it("doesn't log in for a request that doesn't send the login's token, nor for the login endpoint itself", async () => {
      let loginCalls = 0
      server.use(
        http.post(LOGIN_URL, () => { loginCalls++; return HttpResponse.json({ token: 'fresh-token' }) }),
        http.get(TEST_URL, () => HttpResponse.json({ ok: true })),
      )
      mockLoginAutomation({ envVars: [makeEnvVar('access_token', '')] })
      seedDraft()
      activateEnvironment('env-1')

      const noAuth = await renderReady({ authType: 'none', authConfig: null })
      await waitFor(() => expect(noAuth.queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
      await act(async () => { await noAuth.result.current.execute() })
      expect(loginCalls).toBe(0)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
      noAuth.unmount()

      seedDraft({ method: 'POST', url: LOGIN_URL })
      const loginEndpointTab = await renderReady({ endpointId: loginEndpoint.id })
      await waitFor(() => expect(loginEndpointTab.queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
      await act(async () => { await loginEndpointTab.result.current.execute() })

      // The one call is the login endpoint's own Send.
      expect(loginCalls).toBe(1)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
    })

    it('does not refresh before sending when the token variable already has a value', async () => {
      let loginCalls = 0
      server.use(
        http.post(LOGIN_URL, () => { loginCalls++; return HttpResponse.json({ token: 'fresh-token' }) }),
        http.get(TEST_URL, () => HttpResponse.json({ ok: true })),
      )
      mockLoginAutomation({ envVars: [makeEnvVar('access_token', 'already-set')] })
      seedDraft()
      activateEnvironment('env-1')

      const { queryClient, result } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())

      await act(async () => { await result.current.execute() })

      expect(loginCalls).toBe(0)
    })

    it('retries exactly once after a 401, refreshing the token in between, and succeeds', async () => {
      let requestCount = 0
      server.use(
        http.post(LOGIN_URL, () => HttpResponse.json({ token: 'fresh-token' })),
        http.get(TEST_URL, ({ request }) => {
          requestCount++
          const auth = request.headers.get('Authorization')
          if (auth === 'Bearer fresh-token') return HttpResponse.json({ ok: true })
          return HttpResponse.json({ message: 'Unauthenticated' }, { status: 401 })
        }),
      )
      mockLoginAutomation({ envVars: [makeEnvVar('access_token', 'stale-token')] })
      seedDraft()
      activateEnvironment('env-1')

      const { queryClient, result } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())

      await act(async () => { await result.current.execute() })

      expect(requestCount).toBe(2)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
    })

    it('surfaces the 401 as normal after a retry that still fails, without looping further', async () => {
      let requestCount = 0
      server.use(
        http.post(LOGIN_URL, () => HttpResponse.json({ token: 'still-bad-token' })),
        http.get(TEST_URL, () => {
          requestCount++
          return HttpResponse.json({ message: 'Unauthenticated' }, { status: 401 })
        }),
      )
      mockLoginAutomation({ envVars: [makeEnvVar('access_token', 'stale-token')] })
      seedDraft()
      activateEnvironment('env-1')

      const { queryClient, result } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())

      await act(async () => { await result.current.execute() })

      expect(requestCount).toBe(2)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(401)
    })

    it('does not attempt a refresh on 401 when no Login Token Automation is configured', async () => {
      let requestCount = 0
      server.use(
        http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
        http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ message: 'no' }, { status: 401 }) }),
      )
      seedDraft()
      activateEnvironment('env-1')

      const { result } = renderHookWithProviders(() => useExecuteRequest(TAB_ID, { projectId: 'proj-1' }))
      await act(async () => { await result.current.execute() })

      expect(requestCount).toBe(1)
    })
  })

  describe('OAuth2 Client Credentials (ADR 026)', () => {
    const TOKEN_URL = 'https://auth.example.com/oauth/token'
    const OAUTH2 = {
      type: 'oauth2' as const,
      grant_type: 'client_credentials' as const,
      token_url: TOKEN_URL,
      client_id: 'app',
      client_secret: 'shh',
    }

    function mockProject() {
      useAuthStore.setState({ token: mockToken, user: mockUser })
      server.use(http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })))
    }

    async function renderReady(options: { baseUrlDisabled?: boolean; endpointId?: string | null } = {}) {
      const rendered = renderHookWithProviders(() =>
        useExecuteRequest(TAB_ID, {
          authType: 'oauth2',
          authConfig: OAUTH2,
          projectId: 'proj-1',
          endpointId: options.endpointId ?? null,
          baseUrlDisabled: options.baseUrlDisabled,
        }),
      )
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      return rendered
    }

    it('fetches a token before the first send, stores it in your override and sends with it', async () => {
      let tokenRequest: { auth: string | null; accept: string | null; body: string } | null = null
      let capturedAuth: string | null = null
      server.use(
        http.post(TOKEN_URL, async ({ request }) => {
          tokenRequest = { auth: request.headers.get('Authorization'), accept: request.headers.get('Accept'), body: await request.text() }
          return HttpResponse.json({ access_token: 'at-1', token_type: 'Bearer' })
        }),
        http.get(TEST_URL, ({ request }) => {
          capturedAuth = request.headers.get('Authorization')
          return HttpResponse.json({ ok: true })
        }),
      )
      mockProject()
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenRequest).toEqual({ auth: `Basic ${btoa('app:shh')}`, accept: 'application/json', body: 'grant_type=client_credentials' })
      expect(mockVariableOverrides.find((o) => o.project_id === 'proj-1' && o.key === 'oauth2_access_token')?.value).toBe('at-1')
      expect(capturedAuth).toBe('Bearer at-1')
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
    })

    it('records the token request in History first, as a masked oauth2_token entry', async () => {
      const recorded: Array<Record<string, unknown>> = []
      server.use(
        http.post(TOKEN_URL, () => HttpResponse.json({ access_token: 'at-1', refresh_token: 'rt-1' })),
        http.get(TEST_URL, () => HttpResponse.json({ ok: true })),
        http.post(`${API}/endpoints/:endpointId/history`, async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>
          recorded.push(body)
          return HttpResponse.json({
            data: {
              id: `hist-${recorded.length}`, endpoint_id: 'ep-1', kind: body.kind ?? 'request', method: body.method, url: body.url,
              request_headers: body.request_headers, request_body: body.request_body, response_status_code: body.response_status_code,
              response_headers: {}, response_body: body.response_body, duration_ms: 1, created_at: '2026-01-01T00:00:00.000000Z',
            },
          }, { status: 201 })
        }),
      )
      mockProject()
      seedDraft()

      const { result } = await renderReady({ endpointId: 'ep-1' })
      await act(async () => { await result.current.execute() })

      await waitFor(() => expect(recorded).toHaveLength(2))
      expect(recorded[0]).toMatchObject({
        kind: 'oauth2_token',
        method: 'POST',
        url: TOKEN_URL,
        request_headers: expect.objectContaining({ Authorization: '[redacted]' }),
        request_body: 'grant_type=client_credentials',
      })
      expect(JSON.parse(recorded[0].response_body as string)).toEqual({ access_token: '[redacted]', refresh_token: '[redacted]' })
      expect(recorded[1]).toMatchObject({ url: TEST_URL, request_headers: expect.objectContaining({ Authorization: '[redacted]' }) })
      expect(recorded[1].kind).toBeUndefined()
      expect(useJournalStore.getState().entries).toHaveLength(0)
    })

    it('does not fetch when your override already holds a token', async () => {
      let tokenCalls = 0
      let capturedAuth: string | null = null
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'new' }) }),
        http.get(TEST_URL, ({ request }) => { capturedAuth = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )
      mockProject()
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stored' }])
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(capturedAuth).toBe('Bearer stored')
    })

    it('refetches once on a 401 and retries the request once', async () => {
      let tokenCalls = 0
      let requestCount = 0
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'fresh' }) }),
        http.get(TEST_URL, ({ request }) => {
          requestCount++
          return request.headers.get('Authorization') === 'Bearer fresh'
            ? HttpResponse.json({ ok: true })
            : HttpResponse.json({ message: 'expired' }, { status: 401 })
        }),
      )
      mockProject()
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stale' }])
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(1)
      expect(requestCount).toBe(2)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
    })

    it('Stop during the token fetch cancels it: nothing is sent, stored or recorded', async () => {
      let tokenAborted = false
      let requestCount = 0
      server.use(
        http.post(TOKEN_URL, async ({ request }) => {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 5_000)
            request.signal.addEventListener('abort', () => { tokenAborted = true; clearTimeout(timer); resolve() })
          })
          return HttpResponse.json({ access_token: 'late' })
        }),
        http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ ok: true }) }),
      )
      mockProject()
      seedDraft()

      const { result } = await renderReady()
      act(() => { void result.current.execute() })
      await waitFor(() => expect(result.current.isLoading).toBe(true))
      act(() => result.current.cancel())

      await waitFor(() => expect(result.current.isLoading).toBe(false))
      expect(tokenAborted).toBe(true)
      expect(requestCount).toBe(0)
      expect(mockVariableOverrides.find((o) => o.key === 'oauth2_access_token')).toBeUndefined()
      expect(useExecutionStore.getState().tabs[TAB_ID]).toMatchObject({ status: 'idle', error: null, stopped: true })
      expect(useJournalStore.getState().entries).toHaveLength(0)
    })

    it('Stop during the 401-retry token refetch restores the tab and records nothing', async () => {
      let requestCount = 0
      let historyWrites = 0
      let tokenCalls = 0
      server.use(
        http.post(TOKEN_URL, async ({ request }) => {
          tokenCalls++
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 5_000)
            request.signal.addEventListener('abort', () => { clearTimeout(timer); resolve() })
          })
          return HttpResponse.json({ access_token: 'fresh' })
        }),
        http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ message: 'expired' }, { status: 401 }) }),
        http.post(`${API}/endpoints/:endpointId/history`, () => { historyWrites++; return HttpResponse.json({}, { status: 201 }) }),
      )
      mockProject()
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stale' }])
      seedDraft()

      const { result } = await renderReady({ endpointId: 'ep-1' })
      act(() => { void result.current.execute() })
      await waitFor(() => expect(requestCount).toBe(1))
      await waitFor(() => expect(result.current.isLoading).toBe(true))
      await waitFor(() => expect(tokenCalls).toBe(1))
      act(() => result.current.cancel())

      await waitFor(() => expect(useExecutionStore.getState().tabs[TAB_ID]?.stopped).toBe(true))
      expect(useExecutionStore.getState().tabs[TAB_ID]).toMatchObject({ status: 'idle', response: null, error: null })
      expect(result.current.isLoading).toBe(false)
      expect(requestCount).toBe(1)
      expect(historyWrites).toBe(0)
      expect(useJournalStore.getState().entries).toHaveLength(0)
      expect(mockVariableOverrides.find((o) => o.key === 'oauth2_access_token')?.value).toBe('stale')
    })

    it("sends nothing and shows the provider's error when the token fetch fails", async () => {
      let requestCount = 0
      server.use(
        http.post(TOKEN_URL, () => HttpResponse.json({ error: 'invalid_client' }, { status: 401 })),
        http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ ok: true }) }),
      )
      mockProject()
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(requestCount).toBe(0)
      expect(useExecutionStore.getState().tabs[TAB_ID]).toMatchObject({
        status: 'error',
        error: 'OAuth2 token: Token request failed (401) — invalid_client',
      })
    })

    it('does not fetch when the draft sends its own Authorization header, and sends that header as typed', async () => {
      let tokenCalls = 0
      let capturedAuth: string | null = null
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'x' }) }),
        http.get(TEST_URL, ({ request }) => { capturedAuth = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )
      mockProject()
      useUIStore.setState({
        requestDrafts: {
          [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [{ id: 'h-auth', key: 'Authorization', value: 'Bearer hand-typed', enabled: true }], body: '' },
        },
      })

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(capturedAuth).toBe('Bearer hand-typed')
    })

    it('shows the 401 without a retry when the refetch after it fails', async () => {
      let tokenCalls = 0
      let requestCount = 0
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ error: 'invalid_client' }, { status: 401 }) }),
        http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ message: 'expired' }, { status: 401 }) }),
      )
      mockProject()
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stale' }])
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(1)
      expect(requestCount).toBe(1)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(401)
    })

    it('neither fetches nor injects a token with the Base URL toggled off', async () => {
      let tokenCalls = 0
      let capturedAuth: string | null = 'unset'
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'x' }) }),
        http.get(TEST_URL, ({ request }) => { capturedAuth = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )
      mockProject()
      seedDraft()

      const { result } = await renderReady({ baseUrlDisabled: true })
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(capturedAuth).toBeNull()
    })
  })

  describe('OAuth2 Authorization Code (ADR 026 §3, §5)', () => {
    const TOKEN_URL = 'https://auth.example.com/oauth/token'
    const AUTH_URL = 'https://auth.example.com/authorize'
    const OAUTH2 = {
      type: 'oauth2' as const,
      grant_type: 'authorization_code' as const,
      auth_url: AUTH_URL,
      token_url: TOKEN_URL,
      client_id: 'app',
    }

    /** The desktop sign-in window, answering with `callback` for the flow's own state. */
    function mockSignIn(callback: { code?: string; error?: string } | 'cancelled') {
      const signIn = vi.fn(async (authUrl: string) => {
        if (callback === 'cancelled') return { cancelled: true as const }
        return {
          state: new URL(authUrl).searchParams.get('state'),
          code: callback.code ?? null,
          error: callback.error ?? null,
          error_description: null,
        }
      })
      window.electronAPI!.oauth2Authorize = signIn
      return signIn
    }

    async function renderReady(authConfig: AuthConfig = OAUTH2) {
      useAuthStore.setState({ token: mockToken, user: mockUser })
      server.use(http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })))
      const rendered = renderHookWithProviders(() =>
        useExecuteRequest(TAB_ID, { authType: 'oauth2', authConfig, projectId: 'proj-1', endpointId: null }),
      )
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      return rendered
    }

    it('has you sign in before the first send, redeems the code with its PKCE verifier, then sends', async () => {
      let tokenBody = ''
      let capturedAuth: string | null = null
      server.use(
        http.post(TOKEN_URL, async ({ request }) => {
          tokenBody = await request.text()
          return HttpResponse.json({ access_token: 'user-token' })
        }),
        http.get(TEST_URL, ({ request }) => {
          capturedAuth = request.headers.get('Authorization')
          return HttpResponse.json({ ok: true })
        }),
      )
      const signIn = mockSignIn({ code: 'the-code' })
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(signIn).toHaveBeenCalledTimes(1)
      const authUrl = new URL(signIn.mock.calls[0][0])
      const form = new URLSearchParams(tokenBody)
      expect(form.get('grant_type')).toBe('authorization_code')
      expect(form.get('code')).toBe('the-code')
      expect(form.get('redirect_uri')).toBe('http://127.0.0.1/oauth2/callback')
      expect(form.get('client_id')).toBe('app')
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(form.get('code_verifier')!))
      const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      expect(authUrl.searchParams.get('code_challenge')).toBe(challenge)
      expect(mockVariableOverrides.find((o) => o.key === 'oauth2_access_token')?.value).toBe('user-token')
      expect(capturedAuth).toBe('Bearer user-token')
    })

    it('sends nothing and says why when the sign-in is cancelled', async () => {
      let requestCount = 0
      server.use(http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ ok: true }) }))
      mockSignIn('cancelled')
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(requestCount).toBe(0)
      expect(useExecutionStore.getState().tabs[TAB_ID]).toMatchObject({ status: 'error', error: 'OAuth2 token: Sign-in was cancelled' })
    })

    it('shows a 401 as-is — no sign-in, no retry — and offers Get new token', async () => {
      let requestCount = 0
      server.use(http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ message: 'expired' }, { status: 401 }) }))
      const signIn = mockSignIn({ code: 'unused' })
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stale' }])
      seedDraft()

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(signIn).not.toHaveBeenCalled()
      expect(requestCount).toBe(1)
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(401)
      expect(result.current.getNewOAuth2Token).toBeTypeOf('function')
    })

    it('Stop during the desktop sign-in sends no token request once the window answers', async () => {
      let tokenCalls = 0
      let requestCount = 0
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'late' }) }),
        http.get(TEST_URL, () => { requestCount++; return HttpResponse.json({ ok: true }) }),
      )
      let answer!: () => void
      type SignInAnswer = Awaited<ReturnType<NonNullable<typeof window.electronAPI>['oauth2Authorize']>>
      window.electronAPI!.oauth2Authorize = vi.fn((authUrl: string) => new Promise<SignInAnswer>((resolve) => {
        answer = () => resolve({ state: new URL(authUrl).searchParams.get('state'), code: 'late-code', error: null, error_description: null })
      }))
      seedDraft()

      const { result } = await renderReady()
      act(() => { void result.current.execute() })
      await waitFor(() => expect(window.electronAPI!.oauth2Authorize).toHaveBeenCalled())
      act(() => result.current.cancel())
      // On desktop closing the window is the cancel: the Send waits for the window to answer.
      expect(result.current.isLoading).toBe(true)
      await act(async () => { answer() })

      await waitFor(() => expect(result.current.isLoading).toBe(false))
      expect(tokenCalls).toBe(0)
      expect(requestCount).toBe(0)
      expect(mockVariableOverrides.find((o) => o.key === 'oauth2_access_token')).toBeUndefined()
      expect(useExecutionStore.getState().tabs[TAB_ID]).toMatchObject({ status: 'idle', error: null, stopped: true })
    })

    it('offers no Get new token for Client Credentials, which refetches on its own', async () => {
      const { result } = await renderReady({ ...OAUTH2, grant_type: 'client_credentials' })
      expect(result.current.getNewOAuth2Token).toBeNull()
    })
  })
})
