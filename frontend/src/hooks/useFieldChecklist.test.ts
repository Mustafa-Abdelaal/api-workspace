import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockResources } from '@/test/handlers'
import { useFieldChecklist } from './useFieldChecklist'
import type { ExecutionResponse } from '@/types/execution'

const TAB_ID = 'checklist-hook-tab'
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

describe('useFieldChecklist', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── No entries when inputs are absent ────────────────────────────────────────

  it('returns empty array when there is no response yet', async () => {
    const { result } = renderHook(() => useFieldChecklist(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current).toEqual([]))
  })

  it('returns empty array when resourceId is null', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    const { result } = renderHook(() => useFieldChecklist(TAB_ID, null), {
      wrapper: makeWrapper(),
    })
    expect(result.current).toEqual([])
  })

  // ── Full checklist, not just violations ──────────────────────────────────────

  it('lists every resource field as present_valid when the response matches the schema', async () => {
    // mockResourceFields: id (string, required), name (string, required)
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))

    const { result } = renderHook(() => useFieldChecklist(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current).toHaveLength(2))
    expect(result.current).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'id', status: 'present_valid' }),
        expect.objectContaining({ key: 'name', status: 'present_valid' }),
      ]),
    )
  })

  it('lists an absent required field as missing_required', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc"}'))

    const { result } = renderHook(() => useFieldChecklist(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() =>
      expect(result.current).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: 'name', status: 'missing_required' })]),
      ),
    )
  })

  // ── Non-JSON body ─────────────────────────────────────────────────────────────

  it('returns empty array when the response body is not valid JSON', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('not json'))

    const { result } = renderHook(() => useFieldChecklist(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current).toEqual([]))
  })

  // ── Reactivity ────────────────────────────────────────────────────────────────

  it('recomputes when the response changes', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc"}'))

    const { result } = renderHook(() => useFieldChecklist(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() =>
      expect(result.current).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: 'name', status: 'missing_required' })]),
      ),
    )

    act(() => {
      useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    })

    await waitFor(() =>
      expect(result.current).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: 'name', status: 'present_valid' })]),
      ),
    )
  })
})
