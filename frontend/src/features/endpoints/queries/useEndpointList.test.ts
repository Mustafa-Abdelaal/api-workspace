import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { useEndpointList } from './useEndpointList'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

describe('useEndpointList', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('fetches and returns the endpoint list for a project', async () => {
    const { result } = renderHook(() => useEndpointList(projectId), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const projectEndpoints = mockEndpoints.filter((e) => e.project_id === projectId)
    expect(result.current.data).toHaveLength(projectEndpoints.length)
  })

  it('returns all documented fields on each endpoint', async () => {
    const { result } = renderHook(() => useEndpointList(projectId), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const endpoint = result.current.data![0]
    expect(endpoint).toMatchObject({
      id: expect.any(String),
      project_id: expect.any(String),
      method: expect.any(String),
      path: expect.any(String),
      auth_required: expect.any(Boolean),
      created_at: expect.any(String),
      updated_at: expect.any(String),
    })
    // description is a documented nullable contract field — must be present
    expect('description' in endpoint).toBe(true)
    expect(endpoint.description === null || typeof endpoint.description === 'string').toBe(true)
  })

  it('resource_id is nullable', async () => {
    const { result } = renderHook(() => useEndpointList(projectId), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data![0].resource_id).toBeNull()
  })

  it('enters error state when the fetch fails with 500', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const { result } = renderHook(() => useEndpointList(projectId), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('does not fetch when projectId is empty string', () => {
    const { result } = renderHook(() => useEndpointList(''), {
      wrapper: makeWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')
    expect(result.current.data).toBeUndefined()
  })
})
