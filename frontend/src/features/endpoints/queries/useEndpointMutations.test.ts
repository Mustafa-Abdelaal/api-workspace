import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects, mockCreatedEndpointId } from '@/test/handlers'
import { useEndpointList } from './useEndpointList'
import { useCreateEndpoint, useUpdateEndpoint, useDeleteEndpoint } from './useEndpointMutations'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function makeSharedWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

beforeEach(() => {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  localStorage.setItem(
    'auth-storage',
    JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
  )
})

describe('useCreateEndpoint — cache invalidation', () => {
  it('triggers an endpoint list re-fetch after a successful create', async () => {
    let fetchCount = 0
    const created: Endpoint = {
      id: mockCreatedEndpointId,
      project_id: projectId,
      folder_id: null,
      resource_id: null,
      request_schema_id: null,
      order: 0,
      method: 'POST',
      path: '/orders',
      name: null,
      description: null,
      auth_type: 'none',
      auth_config: null,
      query_params: null,
      headers: null,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockEndpoints })
      }),
      http.post(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: created }, { status: 201 }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), create: useCreateEndpoint(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const countBefore = fetchCount

    result.current.create.mutate({ method: 'POST', path: '/orders' })
    await waitFor(() => expect(result.current.create.isSuccess).toBe(true))

    expect(fetchCount).toBeGreaterThan(countBefore)
  })
})

describe('useUpdateEndpoint — cache invalidation', () => {
  it('triggers an endpoint list re-fetch after a successful update', async () => {
    let fetchCount = 0
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockEndpoints })
      }),
      http.patch(`${API}/endpoints/${mockEndpoints[0].id}`, () =>
        HttpResponse.json({ data: { ...mockEndpoints[0], path: '/users/v2' } }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), update: useUpdateEndpoint(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const countBefore = fetchCount

    result.current.update.mutate({ id: mockEndpoints[0].id, payload: { path: '/users/v2' } })
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true))

    expect(fetchCount).toBeGreaterThan(countBefore)
  })
})

describe('useDeleteEndpoint — cache invalidation', () => {
  it('triggers an endpoint list re-fetch after a successful delete', async () => {
    let fetchCount = 0
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockEndpoints })
      }),
      http.delete(`${API}/endpoints/${mockEndpoints[0].id}`, () =>
        new HttpResponse(null, { status: 204 }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), del: useDeleteEndpoint(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const countBefore = fetchCount

    result.current.del.mutate(mockEndpoints[0].id)
    await waitFor(() => expect(result.current.del.isSuccess).toBe(true))

    expect(fetchCount).toBeGreaterThan(countBefore)
  })
})
