import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockDTO, mockDTOFields, mockExamples, mockResources } from '@/test/handlers'
import { useContractHealth } from './useContractHealth'

const API = 'http://localhost:8000/api'
const projectId = mockEndpoints[0].project_id
const dtoEndpointId = mockDTO.endpoint_id // mockEndpoints[1].id

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

describe('useContractHealth', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('produces one row per project endpoint with DTO/resource/example data merged in', async () => {
    const { result } = renderHook(() => useContractHealth(projectId), { wrapper: makeWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    const projectEndpoints = mockEndpoints.filter((e) => e.project_id === projectId)
    expect(result.current.rows).toHaveLength(projectEndpoints.length)

    const dtoRow = result.current.rows.find((r) => r.endpointId === dtoEndpointId)
    expect(dtoRow?.dtoLinked).toBe(true)
    expect(dtoRow?.dtoFieldCount).toBe(mockDTOFields.length)

    const noDtoRow = result.current.rows.find((r) => r.endpointId !== dtoEndpointId)
    expect(noDtoRow?.dtoLinked).toBe(false)
  })

  it('counts examples per endpoint from the real example list response', async () => {
    const { result } = renderHook(() => useContractHealth(projectId), { wrapper: makeWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    const endpointWithExamples = mockExamples[0].endpoint_id
    const row = result.current.rows.find((r) => r.endpointId === endpointWithExamples)
    expect(row?.exampleCount).toBe(
      mockExamples.filter((e) => e.endpoint_id === endpointWithExamples).length,
    )
  })

  it('resolves resource name and field count when an endpoint links a real resource', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...mockEndpoints[0], resource_id: mockResources[0].id }],
        }),
      ),
    )
    const { result } = renderHook(() => useContractHealth(projectId), { wrapper: makeWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.rows[0].resourceLinked).toBe(true)
    expect(result.current.rows[0].resourceName).toBe(mockResources[0].name)
  })

  // ── Empty state ──────────────────────────────────────────────────────────────

  it('returns an empty row list for a project with no endpoints', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [] })),
    )
    const { result } = renderHook(() => useContractHealth(projectId), { wrapper: makeWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.rows).toEqual([])
  })

  // ── Error state ──────────────────────────────────────────────────────────────

  it('surfaces isError when the endpoint list request fails', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const { result } = renderHook(() => useContractHealth(projectId), { wrapper: makeWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  // ── Boundary edge case ───────────────────────────────────────────────────────

  it('does not throw when an endpoint references a resource_id that no longer exists', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...mockEndpoints[0], resource_id: 'deleted-resource-id' }],
        }),
      ),
    )
    const { result } = renderHook(() => useContractHealth(projectId), { wrapper: makeWrapper() })

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.rows[0].resourceLinked).toBe(false)
  })
})
