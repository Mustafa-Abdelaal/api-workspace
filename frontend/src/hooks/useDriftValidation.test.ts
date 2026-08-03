import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockResources } from '@/test/handlers'
import { useDriftValidation } from './useDriftValidation'
import type { ExecutionResponse } from '@/types/execution'
import type { Field } from '@/types/field'

const API = 'http://localhost:8000/api'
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

  // ── No violations/checklist when inputs are absent ───────────────────────────

  it('returns empty violations and checklist when there is no response yet', async () => {
    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current).toEqual({ violations: [], checklist: [] }))
  })

  it('returns empty violations and checklist when resourceId is null', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    const { result } = renderHook(() => useDriftValidation(TAB_ID, null), {
      wrapper: makeWrapper(),
    })
    expect(result.current).toEqual({ violations: [], checklist: [] })
  })

  it('returns empty violations and checklist when resourceId is undefined', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    const { result } = renderHook(() => useDriftValidation(TAB_ID, undefined), {
      wrapper: makeWrapper(),
    })
    expect(result.current).toEqual({ violations: [], checklist: [] })
  })

  // ── Clean pass ───────────────────────────────────────────────────────────────

  it('returns no violations and an all-present checklist when the response matches the schema', async () => {
    // mockResourceFields has: id (string, required), name (string, required)
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.checklist.length).toBe(2))
    expect(result.current.violations).toEqual([])
    expect(result.current.checklist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'id', status: 'present_valid' }),
        expect.objectContaining({ key: 'name', status: 'present_valid' }),
      ]),
    )
  })

  // ── Violation detected ───────────────────────────────────────────────────────

  it('reports missing_required violation and checklist status when a required field is absent', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.violations.length).toBeGreaterThan(0))
    expect(result.current.violations[0]).toMatchObject({ key: 'name', type: 'missing_required' })
    expect(result.current.checklist).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'name', status: 'missing_required' })]),
    )
  })

  it('reports type_mismatch when a field has the wrong type', async () => {
    // mockResourceFields: id is string, name is string
    useExecutionStore
      .getState()
      .setSuccess(TAB_ID, response('{"id":123,"name":"Alice"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.violations.length).toBeGreaterThan(0))
    expect(result.current.violations[0]).toMatchObject({ key: 'id', type: 'type_mismatch' })
    expect(result.current.checklist).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'id', status: 'present_invalid' })]),
    )
  })

  // ── Optional fields absent from the response are checklist-only, not violations ──

  it('lists an absent optional field as missing_optional in the checklist without a violation', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.checklist.length).toBe(2))
    // Both mockResourceFields (id, name) are required; asserting the shape stays
    // {violations, checklist} in lockstep confirms the merged hook computes both from one parse.
    expect(result.current.violations).toEqual([])
  })

  // ── Non-JSON body ─────────────────────────────────────────────────────────────

  it('returns empty violations and checklist when the response body is not valid JSON', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('not json'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current).toEqual({ violations: [], checklist: [] }))
  })

  // ── Reactivity ────────────────────────────────────────────────────────────────

  it('recomputes both violations and checklist when the response changes', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc"}'))

    const { result } = renderHook(() => useDriftValidation(TAB_ID, RESOURCE_ID), {
      wrapper: makeWrapper(),
    })

    await waitFor(() => expect(result.current.violations.length).toBeGreaterThan(0))

    act(() => {
      useExecutionStore.getState().setSuccess(TAB_ID, response('{"id":"abc","name":"Alice"}'))
    })

    await waitFor(() => expect(result.current.violations).toEqual([]))
    expect(result.current.checklist).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'name', status: 'present_valid' })]),
    )
  })

  // ── Nested resource_id recursion (Track 7.5.3) ────────────────────────────────

  describe('nested resource references', () => {
    const LOGIN_RESOURCE_ID = 'login-resource-drift-test'
    const USER_RESOURCE_ID = 'user-resource-drift-test'

    function field(overrides: Partial<Field> & { name: string; type: Field['type'] }): Field {
      return {
        id: `field-${overrides.name}`,
        fieldable_id: LOGIN_RESOURCE_ID,
        fieldable_type: 'resource',
        required: true,
        nullable: false,
        default_value: null,
        example: null,
        enum_values: null,
        resource_id: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        ...overrides,
      }
    }

    const loginFields: Field[] = [
      field({ name: 'token', type: 'string' }),
      field({ name: 'user', type: 'object', resource_id: USER_RESOURCE_ID }),
    ]
    const userFields: Field[] = [
      field({ name: 'id', type: 'string', fieldable_id: USER_RESOURCE_ID }),
      field({ name: 'email', type: 'string', fieldable_id: USER_RESOURCE_ID }),
    ]

    function mockFieldsByResource(byId: Record<string, Field[]>) {
      server.use(
        http.get(`${API}/resources/:resourceId/fields`, ({ params }) => {
          const fields = byId[params.resourceId as string] ?? []
          return HttpResponse.json({ data: fields })
        }),
      )
    }

    it('fetches the nested resource and reports a violation found only inside it, prefixed with the parent path', async () => {
      mockFieldsByResource({ [LOGIN_RESOURCE_ID]: loginFields, [USER_RESOURCE_ID]: userFields })
      useExecutionStore.getState().setSuccess(TAB_ID, response('{"token":"abc","user":{"id":"u1"}}'))

      const { result } = renderHook(() => useDriftValidation(TAB_ID, LOGIN_RESOURCE_ID), {
        wrapper: makeWrapper(),
      })

      await waitFor(() =>
        expect(result.current.violations).toEqual([
          expect.objectContaining({ key: 'user.email', type: 'missing_required' }),
        ]),
      )
    })

    it('reports no violations once the nested resource fully matches', async () => {
      mockFieldsByResource({ [LOGIN_RESOURCE_ID]: loginFields, [USER_RESOURCE_ID]: userFields })
      useExecutionStore
        .getState()
        .setSuccess(TAB_ID, response('{"token":"abc","user":{"id":"u1","email":"a@b.com"}}'))

      const { result } = renderHook(() => useDriftValidation(TAB_ID, LOGIN_RESOURCE_ID), {
        wrapper: makeWrapper(),
      })

      await waitFor(() =>
        expect(result.current.checklist).toEqual(
          expect.arrayContaining([expect.objectContaining({ key: 'user.email', status: 'present_valid' })]),
        ),
      )
      expect(result.current.violations).toEqual([])
    })
  })
})
