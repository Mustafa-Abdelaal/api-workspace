import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { useExecuteRequest } from './useExecuteRequest'

const TAB_ID = 'tab-use-execute'
const TEST_URL = 'https://api.example.com/use-execute-test'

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
    responseResults: {},
  })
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
    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    expect(result.current.isLoading).toBe(false)
    expect(result.current.status).toBe('idle')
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

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))

    act(() => { void result.current.execute() })
    await waitFor(() => expect(result.current.isLoading).toBe(true))
    expect(result.current.status).toBe('loading')

    resolveRequest(HttpResponse.json({ ok: true }) as unknown as Response)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
  })

  it('sets executionStore status to success after a 200 response', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ hello: 'world' })))
    seedDraft()

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(result.current.status).toBe('success')
    expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
  })

  it('sets executionStore status to error when fetch rejects (status 0)', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network down'))

    try {
      seedDraft()
      const { result } = renderHook(() => useExecuteRequest(TAB_ID))
      await act(async () => { await result.current.execute() })

      expect(result.current.status).toBe('error')
      expect(useExecutionStore.getState().tabs[TAB_ID].error).toBe('Network down')
    } finally {
      globalThis.fetch = original
    }
  })

  // ── Journal writes ─────────────────────────────────────────────────────────

  it('adds a journal entry after a successful GET', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ data: 'ok' })))
    seedDraft()

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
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
      const { result } = renderHook(() => useExecuteRequest(TAB_ID))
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

    const { result } = renderHook(() =>
      useExecuteRequest(TAB_ID, { endpointName: 'List Users' }),
    )
    await act(async () => { await result.current.execute() })

    expect(useJournalStore.getState().entries[0].endpointName).toBe('List Users')
  })

  it('stores null endpointName when option is not provided', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({})))
    seedDraft()

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useJournalStore.getState().entries[0].endpointName).toBeNull()
  })

  // ── Auth injection ─────────────────────────────────────────────────────────

  it('injects Authorization: Bearer header when authRequired=true and token variable exists', async () => {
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
      responseResults: {},
      globalVariables: [{ id: 'v1', key: 'token', value: 'my-secret-token' }],
    })

    const { result } = renderHook(() =>
      useExecuteRequest(TAB_ID, { authRequired: true }),
    )
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer my-secret-token')
  })

  it('does not inject auth when authRequired=false', async () => {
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
      responseResults: {},
      globalVariables: [{ id: 'v1', key: 'token', value: 'should-not-appear' }],
    })

    const { result } = renderHook(() =>
      useExecuteRequest(TAB_ID, { authRequired: false }),
    )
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

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer draft-token', enabled: true }],
          body: '',
        },
      },
      responseResults: {},
      globalVariables: [{ id: 'v1', key: 'token', value: 'injected-token' }],
    })

    const { result } = renderHook(() =>
      useExecuteRequest(TAB_ID, { authRequired: true }),
    )
    await act(async () => { await result.current.execute() })

    // Draft header wins; injected-token must NOT appear
    expect(capturedAuth).toBe('Bearer draft-token')
  })

  // ── Backward-compat: main store writes ────────────────────────────────────

  it('writes the response result to the main UIStore for backward compatibility', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ legacy: true })))
    seedDraft()

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const stored = useUIStore.getState().responseResults[TAB_ID]
    expect(stored).not.toBeNull()
    expect(stored!.status).toBe(200)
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
    const { result } = renderHook(() => useExecuteRequest(TAB_ID))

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

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(called).toBe(false)
    expect(useJournalStore.getState().entries).toHaveLength(0)
  })

  // ── Scope resolution: env → project → global ──────────────────────────────

  it('resolves a URL variable from the active environment scope', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://env.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      responseResults: {},
      globalVariables: [{ id: 'gv1', key: 'base_url', value: 'https://global.example.com' }],
      environments: [
        { id: 'env-1', name: 'Local', variables: [{ id: 'ev1', key: 'base_url', value: 'https://env.example.com' }] },
      ],
      activeEnvironmentId: 'env-1',
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://env.example.com/items')
  })

  it('falls through to project scope when env does not define the variable', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://proj.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      responseResults: {},
      selectedProjectId: 'proj-1',
      globalVariables: [{ id: 'gv1', key: 'base_url', value: 'https://global.example.com' }],
      projectVariables: { 'proj-1': [{ id: 'pv1', key: 'base_url', value: 'https://proj.example.com' }] },
      environments: [
        { id: 'env-1', name: 'Local', variables: [] },
      ],
      activeEnvironmentId: 'env-1',
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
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

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      responseResults: {},
      selectedProjectId: 'proj-1',
      globalVariables: [{ id: 'gv1', key: 'base_url', value: 'https://global.example.com' }],
      projectVariables: { 'proj-1': [] },
      environments: [
        { id: 'env-1', name: 'Local', variables: [] },
      ],
      activeEnvironmentId: 'env-1',
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://global.example.com/items')
  })

  it('env variable masks the same key at project and global scope', async () => {
    let capturedHeader: string | null = null
    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedHeader = request.headers.get('X-Region')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'X-Region', value: '{{region}}', enabled: true }],
          body: '',
        },
      },
      responseResults: {},
      selectedProjectId: 'proj-1',
      globalVariables: [{ id: 'gv1', key: 'region', value: 'global-us' }],
      projectVariables: { 'proj-1': [{ id: 'pv1', key: 'region', value: 'proj-eu' }] },
      environments: [
        { id: 'env-1', name: 'Staging', variables: [{ id: 'ev1', key: 'region', value: 'env-ap' }] },
      ],
      activeEnvironmentId: 'env-1',
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedHeader).toBe('env-ap')
  })

  // ── Chain rule extractions ────────────────────────────────────────────────

  it('writes an extracted value to the global scope after execution', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ data: { token: 'abc123' } })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'data.token', variableKey: 'auth_token', scope: 'global' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const global = useUIStore.getState().globalVariables
    const written = global.find((v) => v.key === 'auth_token')
    expect(written?.value).toBe('abc123')
  })

  it('updates an existing global variable rather than creating a duplicate', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ token: 'new-value' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      globalVariables: [{ id: 'existing', key: 'auth_token', value: 'old-value' }],
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'token', variableKey: 'auth_token', scope: 'global' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const globals = useUIStore.getState().globalVariables
    expect(globals).toHaveLength(1)
    expect(globals[0].value).toBe('new-value')
  })

  it('writes an extracted value to the active environment scope', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ access_token: 'env-token' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      environments: [{ id: 'env-1', name: 'Local', variables: [] }],
      activeEnvironmentId: 'env-1',
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'access_token', variableKey: 'token', scope: 'env' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const envVars = useUIStore.getState().environments.find((e) => e.id === 'env-1')?.variables ?? []
    const written = envVars.find((v) => v.key === 'token')
    expect(written?.value).toBe('env-token')
  })

  it('writes an extracted value to the project scope', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ key: 'proj-val' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      selectedProjectId: 'proj-1',
      projectVariables: { 'proj-1': [] },
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'key', variableKey: 'proj_var', scope: 'project' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    const projVars = useUIStore.getState().projectVariables['proj-1'] ?? []
    const written = projVars.find((v) => v.key === 'proj_var')
    expect(written?.value).toBe('proj-val')
  })

  it('skips a rule when the JSON path does not resolve', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ other: 'value' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'missing.path', variableKey: 'x', scope: 'global' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().globalVariables).toHaveLength(0)
  })

  it('skips all rules when the response body is not valid JSON', async () => {
    server.use(http.get(TEST_URL, () => new HttpResponse('not json', { status: 200 })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'a', variableKey: 'x', scope: 'global' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().globalVariables).toHaveLength(0)
  })

  it('skips a rule with a blank JSON path', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ a: 'v' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: '   ', variableKey: 'x', scope: 'global' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().globalVariables).toHaveLength(0)
  })

  it('skips a rule with a blank variable key', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ a: 'v' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 'a', variableKey: '', scope: 'global' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().globalVariables).toHaveLength(0)
  })

  it('skips project-scoped rule when no selectedProjectId is set', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ t: 'val' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      selectedProjectId: null,
      projectVariables: {},
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 't', variableKey: 'proj_var', scope: 'project' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().projectVariables).toEqual({})
  })

  it('skips env-scoped rule when no active environment is set', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ t: 'val' })))
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'GET', url: TEST_URL, headers: [], body: '' } },
      responseResults: {},
      environments: [],
      activeEnvironmentId: null,
      chainRules: {
        [TAB_ID]: [{ id: 'r1', jsonPath: 't', variableKey: 'x', scope: 'env' }],
      },
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(useUIStore.getState().environments).toHaveLength(0)
  })

  it('uses global scope when no active environment is set', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get('https://global.example.com/items', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/items', headers: [], body: '' },
      },
      responseResults: {},
      globalVariables: [{ id: 'gv1', key: 'base_url', value: 'https://global.example.com' }],
      activeEnvironmentId: null,
    })

    const { result } = renderHook(() => useExecuteRequest(TAB_ID))
    await act(async () => { await result.current.execute() })

    expect(capturedUrl).toBe('https://global.example.com/items')
  })
})
