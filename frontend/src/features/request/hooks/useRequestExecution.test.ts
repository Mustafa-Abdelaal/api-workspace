import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { QueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import { globalVariableQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { useRequestExecution } from './useRequestExecution'

const TAB_ID = 'tab-exec-test'
const TEST_URL = 'https://api.example.com/exec-test'

// Forces Raw mode explicitly — these tests exercise raw-body-passthrough
// behavior (typing/serializing JSON straight into draft.body), independent
// of whichever mode is the default (Task 7.3: default is now 'form').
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
    bodyModes: { [TAB_ID]: 'raw' },
  })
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

describe('useRequestExecution', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
  })

  // ── Initial state ──────────────────────────────────────────────────────────

  it('starts with isLoading = false', () => {
    seedDraft()
    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
    expect(result.current.isLoading).toBe(false)
  })

  // ── Happy path — successful 200 ────────────────────────────────────────────

  it('writes a response to the execution store on a successful GET', async () => {
    server.use(
      http.get(TEST_URL, () => HttpResponse.json({ message: 'hello' })),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    const stored = useExecutionStore.getState().tabs[TAB_ID]?.response
    expect(stored).not.toBeNull()
    expect(stored!.status).toBe(200)
    expect(stored!.body).toContain('hello')
    expect(stored!.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('records non-2xx status codes faithfully', async () => {
    server.use(
      http.get(TEST_URL, () =>
        HttpResponse.json({ message: 'Not Found' }, { status: 404 }),
      ),
    )
    seedDraft()

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    const stored = useExecutionStore.getState().tabs[TAB_ID]?.response
    expect(stored!.status).toBe(404)
  })

  // ── In-flight loading state ────────────────────────────────────────────────

  it('sets isLoading to true while the request is in flight, then false on completion', async () => {
    let resolveRequest!: (r: Response) => void

    server.use(
      http.get(TEST_URL, () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve
        }),
      ),
    )

    seedDraft()

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    // Fire without awaiting so we can inspect the in-flight state
    act(() => {
      void result.current.execute()
    })

    await waitFor(() => expect(result.current.isLoading).toBe(true))

    // Resolve the pending request before the test ends
    resolveRequest(HttpResponse.json({ ok: true }) as unknown as Response)

    await waitFor(() => expect(result.current.isLoading).toBe(false))
  })

  // ── Network / CORS error ───────────────────────────────────────────────────
  //
  // Throwing inside an MSW handler is caught by MSW itself, not propagated to
  // the fetch caller as a network-level rejection. To simulate a network failure
  // where `fetch` rejects (e.g., CORS block, DNS failure), we mock `fetch` directly.

  it('stores status 0 and the error message when fetch rejects', async () => {
    // globalThis.fetch is used rather than global.fetch — `global` is a Node.js-specific
    // identifier not present in the ES2023+DOM TypeScript lib. globalThis is the standard
    // cross-environment global object (ES2020+) and satisfies the type checker.
    const originalFetch = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network connection failed'))

    try {
      seedDraft()
      const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

      await act(async () => {
        await result.current.execute()
      })

      const tab = useExecutionStore.getState().tabs[TAB_ID]
      expect(tab?.status).toBe('error')
      expect(tab?.error).toBe('Network connection failed')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  // ── Re-entrant guard ──────────────────────────────────────────────────────
  //
  // The `isLoading` guard (line: `if (!draft || isLoading) return`) must
  // prevent a second execute() call from reaching the network while the first
  // is still in flight. This test verifies that branch is actually exercised.

  it('ignores a second execute() call while the first request is still in flight', async () => {
    let callCount = 0
    let resolveRequest!: (r: Response) => void

    server.use(
      http.get(TEST_URL, () => {
        callCount++
        return new Promise<Response>((resolve) => {
          resolveRequest = resolve
        })
      }),
    )

    seedDraft()

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    // Launch the first request — stays in flight
    act(() => { void result.current.execute() })

    // Wait until the React state update to isLoading=true has been flushed
    await waitFor(() => expect(result.current.isLoading).toBe(true))

    // Fire again while still loading — must be a no-op (isLoading guard)
    await act(async () => {
      await result.current.execute()
    })

    // Only the first call should have reached the MSW handler
    expect(callCount).toBe(1)

    // Drain the hanging request so it doesn't leak into the next test
    resolveRequest(HttpResponse.json({ done: true }) as unknown as Response)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
  })

  // ── Body methods ───────────────────────────────────────────────────────────
  //
  // All three body methods share the same BODY_METHODS set. Each must be
  // tested explicitly — a change to the set (e.g., removing PATCH) would
  // otherwise go undetected.

  it('sends Content-Type: application/json when method is POST and body is non-empty', async () => {
    let capturedContentType: string | null = null

    server.use(
      http.post(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('Content-Type')
        return HttpResponse.json({ created: true }, { status: 201 })
      }),
    )

    seedDraft({ method: 'POST', body: '{"name":"test"}' })

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    expect(capturedContentType).toContain('application/json')
  })

  it('sends Content-Type: application/json when method is PUT and body is non-empty', async () => {
    let capturedContentType: string | null = null

    server.use(
      http.put(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('Content-Type')
        return HttpResponse.json({ updated: true })
      }),
    )

    seedDraft({ method: 'PUT', body: '{"name":"updated"}' })

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    expect(capturedContentType).toContain('application/json')
  })

  it('sends Content-Type: application/json when method is PATCH and body is non-empty', async () => {
    let capturedContentType: string | null = null

    server.use(
      http.patch(TEST_URL, ({ request }) => {
        capturedContentType = request.headers.get('Content-Type')
        return HttpResponse.json({ patched: true })
      }),
    )

    seedDraft({ method: 'PATCH', body: '{"status":"active"}' })

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    expect(capturedContentType).toContain('application/json')
  })

  it('sends the body of a DELETE request', async () => {
    let capturedBody: string | null = null

    server.use(
      http.delete(TEST_URL, async ({ request }) => {
        capturedBody = await request.text()
        return HttpResponse.json({ deleted: true })
      }),
    )

    seedDraft({ method: 'DELETE', body: '{"ids":[1,2]}' })

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    expect(capturedBody).toBe('{"ids":[1,2]}')
  })

  // ── Custom header forwarding ───────────────────────────────────────────────

  it('forwards enabled headers and skips disabled ones', async () => {
    let capturedAuth: string | null = null
    let capturedSkipped: string | null = null

    server.use(
      http.get(TEST_URL, ({ request }) => {
        capturedAuth = request.headers.get('Authorization')
        capturedSkipped = request.headers.get('X-Skipped')
        return HttpResponse.json({})
      }),
    )

    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [
            { id: 'h1', key: 'Authorization', value: 'Bearer abc', enabled: true },
            { id: 'h2', key: 'X-Skipped', value: 'should-not-appear', enabled: false },
          ],
          body: '',
        },
      },
    })

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    expect(capturedAuth).toBe('Bearer abc')
    expect(capturedSkipped).toBeNull()
  })

  // ── Interpolation ─────────────────────────────────────────────────────────

  it('interpolates {{markers}} in the URL using global variables before fetch', async () => {
    const RESOLVED_URL = 'https://api.example.com/exec-test'
    server.use(http.get(RESOLVED_URL, () => HttpResponse.json({ resolved: true })))

    seedGlobals([{ key: 'base_url', value: 'https://api.example.com' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '{{base_url}}/exec-test', headers: [], body: '' },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    const stored = useExecutionStore.getState().tabs[TAB_ID]?.response
    expect(stored!.status).toBe(200)
    expect(stored!.body).toContain('resolved')
  })

  it('interpolates {{markers}} in header values using global variables before fetch', async () => {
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
        [TAB_ID]: {
          method: 'GET',
          url: TEST_URL,
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer {{token}}', enabled: true }],
          body: '',
        },
      },
    })

    const { result, queryClient } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedAuth).toBe('Bearer my-secret-token')
  })

  it('interpolates {{markers}} in the request body using global variables before fetch', async () => {
    let capturedBody: unknown = null
    server.use(
      http.post(TEST_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ created: true }, { status: 201 })
      }),
    )

    seedGlobals([{ key: 'user_id', value: '42' }])
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'POST',
          url: TEST_URL,
          headers: [],
          body: '{"userId":"{{user_id}}"}',
        },
      },
      bodyModes: { [TAB_ID]: 'raw' },
    })

    const { result, queryClient } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
    await waitForGlobals(queryClient)
    await act(async () => { await result.current.execute() })

    expect(capturedBody).toEqual({ userId: '42' })
  })

  // Superseded by the block-before-dispatch guard added for the unresolved-variable
  // pre-flight check (see useExecuteRequest.ts's `unresolvedKeys.length > 0` early
  // return, and its own up-to-date coverage in useExecuteRequest.test.ts) — a header
  // referencing an unresolved `{{var}}` now blocks the whole request instead of being
  // sent literally, since a request that would just 401/404 on template text isn't
  // more transparent than one that never goes out with a clear reason why.
  it('blocks dispatch entirely — never sends the literal {{marker}} — when a header references an unresolved variable', async () => {
    let requestReceived = false
    server.use(
      http.get(TEST_URL, () => {
        requestReceived = true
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
      // no Global variables seeded (the MSW mock resets after every test) — no scope to resolve from
    })

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
    expect(result.current.unresolvedVariables).toContain('token')

    await act(async () => { await result.current.execute() })

    expect(requestReceived).toBe(false)
  })

  // ── Journal side-effect ───────────────────────────────────────────────────
  //
  // useRequestExecution delegates to useExecuteRequest, which writes a
  // JournalEntry to useJournalStore after each completed execution.

  it('writes a journal entry to journalStore after a successful request', async () => {
    server.use(http.get(TEST_URL, () => HttpResponse.json({ ok: true })))
    seedDraft()

    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
    await act(async () => { await result.current.execute() })

    const entries = useJournalStore.getState().entries
    expect(entries).toHaveLength(1)
    expect(entries[0].method).toBe('GET')
    expect(entries[0].url).toBe(TEST_URL)
    expect(entries[0].status).toBe(200)
  })

  it('writes a journal entry even when fetch rejects (status 0)', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    try {
      seedDraft()
      const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))
      await act(async () => { await result.current.execute() })

      const entries = useJournalStore.getState().entries
      expect(entries).toHaveLength(1)
      expect(entries[0].status).toBe(0)
    } finally {
      globalThis.fetch = original
    }
  })

  // ── No-op guards ──────────────────────────────────────────────────────────

  it('does not execute when no draft exists for the tabId', async () => {
    let called = false
    server.use(http.get(TEST_URL, () => { called = true; return HttpResponse.json({}) }))

    // No draft seeded — store is empty
    const { result } = renderHookWithProviders(() => useRequestExecution(TAB_ID))

    await act(async () => {
      await result.current.execute()
    })

    expect(called).toBe(false)
    expect(useExecutionStore.getState().tabs[TAB_ID]).toBeUndefined()
  })
})
