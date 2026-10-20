import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects, mockCreatedEndpointId } from '@/test/handlers'
import { useEndpointList } from './useEndpointList'
import { useCreateEndpoint, useUpdateEndpoint, useDeleteEndpoint, useRemoveStringFromEndpoints, useBulkUpdateEndpointAuth } from './useEndpointMutations'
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
      response_shape: 'single',
      response_wrapped: true,
      order: 0,
      method: 'POST',
      path: '/orders',
      name: null,
      description: null,
      auth_type: 'none',
      auth_config: null,
      query_params: null,
      headers: null,
      body: null,
      body_mode: null,
      path_params: null,
      is_local: false,
      source: null,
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

describe('useRemoveStringFromEndpoints', () => {
  const taggedEndpoints: Endpoint[] = [
    { ...mockEndpoints[0], path: '{{tenant.url}}login' },
    { ...mockEndpoints[1], path: '/users' },
  ]

  it('PATCHes only the endpoints containing the string, invalidates the list, and reports the count', async () => {
    let fetchCount = 0
    let patchCount = 0
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => {
        fetchCount++
        return HttpResponse.json({ data: taggedEndpoints })
      }),
      http.patch(`${API}/endpoints/${taggedEndpoints[0].id}`, async ({ request }) => {
        patchCount++
        const body = (await request.json()) as { path?: string }
        return HttpResponse.json({ data: { ...taggedEndpoints[0], path: body.path } })
      }),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), remove: useRemoveStringFromEndpoints(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const fetchesBefore = fetchCount

    result.current.remove.mutate('{{tenant.url}}')
    await waitFor(() => expect(result.current.remove.isSuccess).toBe(true))

    expect(patchCount).toBe(1)
    expect(result.current.remove.data).toEqual({ affected: 1, managedSkipped: 0, skipped: false })
    expect(fetchCount).toBeGreaterThan(fetchesBefore)
  })

  it('makes no network calls when no endpoint contains the string', async () => {
    let patchCount = 0
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: mockEndpoints })),
      http.patch(`${API}/endpoints/:id`, () => {
        patchCount++
        return HttpResponse.json({ data: mockEndpoints[0] })
      }),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), remove: useRemoveStringFromEndpoints(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))

    result.current.remove.mutate('{{tenant.url}}')
    await waitFor(() => expect(result.current.remove.isSuccess).toBe(true))

    expect(result.current.remove.data).toEqual({ affected: 0, managedSkipped: 0, skipped: false })
    expect(patchCount).toBe(0)
  })

  it('makes no network calls for a whitespace-only search string', async () => {
    let listFetchCount = 0
    let patchCount = 0
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => {
        listFetchCount++
        return HttpResponse.json({ data: taggedEndpoints })
      }),
      http.patch(`${API}/endpoints/:id`, () => {
        patchCount++
        return HttpResponse.json({ data: taggedEndpoints[0] })
      }),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), remove: useRemoveStringFromEndpoints(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const listFetchesBefore = listFetchCount

    result.current.remove.mutate('   ')
    await waitFor(() => expect(result.current.remove.isSuccess).toBe(true))

    expect(result.current.remove.data).toEqual({ affected: 0, managedSkipped: 0, skipped: true })
    expect(patchCount).toBe(0)
    expect(listFetchCount).toBe(listFetchesBefore)
  })

  it('surfaces an error and does not report success when a PATCH call fails', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: taggedEndpoints })),
      http.patch(`${API}/endpoints/${taggedEndpoints[0].id}`, () =>
        HttpResponse.json({ message: 'Server error' }, { status: 500 }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), remove: useRemoveStringFromEndpoints(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))

    result.current.remove.mutate('{{tenant.url}}')
    await waitFor(() => expect(result.current.remove.isError).toBe(true))

    expect(result.current.remove.isSuccess).toBe(false)
  })
})

describe('useBulkUpdateEndpointAuth', () => {
  it('sends the selected endpoint ids and target auth type, and patches the cached list from the response', async () => {
    let fetchCount = 0
    let submitted: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockEndpoints })
      }),
      http.patch(`${API}/projects/:projectId/endpoints/bulk-auth`, async ({ request }) => {
        submitted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          data: [{ ...mockEndpoints[0], auth_type: 'inherit', auth_config: null }],
        })
      }),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useEndpointList(projectId), bulk: useBulkUpdateEndpointAuth(projectId) }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const countBefore = fetchCount

    result.current.bulk.mutate({ endpointIds: [mockEndpoints[0].id], authType: 'inherit' })
    await waitFor(() => expect(result.current.bulk.isSuccess).toBe(true))

    expect(submitted).toEqual({ endpoint_ids: [mockEndpoints[0].id], auth_type: 'inherit', auth_config: null })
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
