import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockResources } from '@/test/handlers'
import { useDriftValidation } from './useDriftValidation'
import type { ExecutionResponse } from '@/types/execution'

const TAB_ID = 'drift-hook-tab'
const RESOURCE_ID = mockResources[0].id

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

function response(body: string): ExecutionResponse {
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body,
    durationMs: 50,
  }
}

describe('useDriftValidation', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── No violations when inputs are absent ─────────────────────────────────────

  it('returns empty array when there is no response yet', async () => {
    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current).toEqual([]))
  })

  it('returns empty array when resourceId is null', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    const { result } = renderHook(() => useDriftValidation(TAB_ID, null), {
      wrapper: makeWrapper(),
    })
    expect(result.current).toEqual([])
  })

  it('returns empty array when resourceId is undefined', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    const { result } = renderHook(() => useDriftValidation(TAB_ID, undefined), {
      wrapper: makeWrapper(),
    })
    expect(result.current).toEqual([])
  })

  // ── Clean pass ───────────────────────────────────────────────────────────────

  it('returns no violations when the response matches the resource schema', async () => {
    // mockResourceFields has: id (string, required), name (string, required)
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current).toEqual([]))
  })

  // ── Violation detected ───────────────────────────────────────────────────────

  it('reports missing_required when a required field is absent from the response', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.length).toBeGreaterThan(0))
    expect(result.current[0]).toMatchObject({ key: 'name', type: 'missing_required' })
  })

  it('reports type_mismatch when a field has the wrong type', async () => {
    // mockResourceFields: id is string, name is string
    useExecutionStore
      .getState()
      .setSuccess(TAB_ID, response('{"id":123,"name":"Alice"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.length).toBeGreaterThan(0))
    expect(result.current[0]).toMatchObject({ key: 'id', type: 'type_mismatch' })
  })

  // ── Non-JSON body ─────────────────────────────────────────────────────────────

  it('returns empty array when the response body is not valid JSON', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('not json'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current).toEqual([]))
  })

  // ── Reactivity ────────────────────────────────────────────────────────────────

  it('recomputes when the response changes', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.length).toBeGreaterThan(0))

    act(() => {
      useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    })

    await waitFor(() => expect(result.current).toEqual([]))
  })
})
