import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { useLinkResource } from './useLinkResource'

const API = 'http://localhost:8000/api'
const endpoint = mockEndpoints[0]

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return createElement(QueryClientProvider, { client }, children)
}

describe('useLinkResource', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('sends the list shape with the Resource in one PATCH', async () => {
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
    )
    const { result } = renderHook(() => useLinkResource(mockProjects[0].id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        endpointId: endpoint.id,
        resourceId: 'r1',
        response_shape: 'list',
        response_wrapped: true,
      })
    })

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toEqual({ resource_id: 'r1', response_shape: 'list', response_wrapped: true })
  })

  it('sends only resource_id when no shape is given', async () => {
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
    )
    const { result } = renderHook(() => useLinkResource(mockProjects[0].id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ endpointId: endpoint.id, resourceId: 'r1' })
    })

    await waitFor(() => expect(patches).toHaveLength(1))
    const body = patches[0] as Record<string, unknown>
    expect(body).toEqual({ resource_id: 'r1' })
    expect(body).not.toHaveProperty('response_shape')
    expect(body).not.toHaveProperty('response_wrapped')
  })

  // A bare top-level array links as List *not* under data: `response_wrapped: false` must reach the
  // PATCH, so the `!== undefined` guard (not a truthiness check) is load-bearing.
  it('sends response_wrapped: false for a bare list shape', async () => {
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
    )
    const { result } = renderHook(() => useLinkResource(mockProjects[0].id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        endpointId: endpoint.id,
        resourceId: 'r1',
        response_shape: 'list',
        response_wrapped: false,
      })
    })

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toEqual({ resource_id: 'r1', response_shape: 'list', response_wrapped: false })
  })

  it('creates only the missing extras', async () => {
    const patches: unknown[] = []
    const batches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
      http.get(`${API}/endpoints/${endpoint.id}/response-fields`, () =>
        HttpResponse.json({ data: [{ id: 'f1', name: 'success' }] }),
      ),
      http.post(`${API}/endpoints/${endpoint.id}/response-fields/batch`, async ({ request }) => {
        batches.push(await request.json())
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
    )
    const { result } = renderHook(() => useLinkResource(mockProjects[0].id), { wrapper })
    const status = { name: 'status', type: 'string', nullable: false, required: true } as const

    await act(async () => {
      await result.current.mutateAsync({
        endpointId: endpoint.id,
        resourceId: 'r1',
        response_shape: 'paginated',
        response_wrapped: true,
        extraFields: [{ name: 'success', type: 'boolean', nullable: false, required: true }, status],
      })
    })

    expect(patches).toEqual([{ resource_id: 'r1', response_shape: 'paginated', response_wrapped: true }])
    expect(batches).toEqual([{ fields: [status] }])
  })
})