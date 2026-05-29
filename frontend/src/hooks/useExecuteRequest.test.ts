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
})
