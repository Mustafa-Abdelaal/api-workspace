import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { useCreateResourceWithFields } from './useCreateResourceWithFields'

const API = 'http://localhost:8000/api'
const endpoint = mockEndpoints[0]

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return createElement(QueryClientProvider, { client }, children)
}

describe('useCreateResourceWithFields', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('links a Resource built from a real response body as not under data (ADR 030)', async () => {
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
    )
    const { result } = renderHook(() => useCreateResourceWithFields(mockProjects[0].id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        endpointId: endpoint.id,
        resource: { name: 'Extracted' },
        fields: [{ name: 'id', type: 'string' }],
      })
    })

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toMatchObject({ resource_id: expect.any(String), response_wrapped: false })
  })

  it('links a wrapped list as list shape under data', async () => {
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
    )
    const { result } = renderHook(() => useCreateResourceWithFields(mockProjects[0].id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        endpointId: endpoint.id,
        resource: { name: 'Book' },
        fields: [{ name: 'id', type: 'integer' }],
        response_shape: 'list',
        response_wrapped: true,
      })
    })

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toMatchObject({ resource_id: expect.any(String), response_shape: 'list', response_wrapped: true })
  })

  it('omits response_shape when not given (default stays not-under-data)', async () => {
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: endpoint })
      }),
    )
    const { result } = renderHook(() => useCreateResourceWithFields(mockProjects[0].id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        endpointId: endpoint.id,
        resource: { name: 'Extracted' },
        fields: [{ name: 'id', type: 'string' }],
      })
    })

    await waitFor(() => expect(patches).toHaveLength(1))
    const body = patches[0] as Record<string, unknown>
    expect(body).toMatchObject({ resource_id: expect.any(String), response_wrapped: false })
    expect(body).not.toHaveProperty('response_shape')
  })
})
