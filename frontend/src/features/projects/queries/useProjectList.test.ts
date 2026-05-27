import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useProjectList } from './useProjectList'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects } from '@/test/handlers'

const API = 'http://localhost:8000/api'

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

describe('useProjectList', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    localStorage.clear()
  })

  it('fetches and returns the list of projects when authenticated', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })

    const { result } = renderHook(() => useProjectList(), { wrapper: makeWrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(result.current.data).toHaveLength(mockProjects.length)
    expect(result.current.data?.[0].name).toBe('Alpha API')
    expect(result.current.data?.[1].name).toBe('Beta Service')
  })

  it('correctly deserializes nullable description', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })

    const { result } = renderHook(() => useProjectList(), { wrapper: makeWrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(result.current.data?.[1].description).toBeNull()
  })

  it('exposes all documented Project fields on each item', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })

    const { result } = renderHook(() => useProjectList(), { wrapper: makeWrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    const project = result.current.data?.[0]
    expect(project).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      created_at: expect.any(String),
      updated_at: expect.any(String),
    })
  })

  it('enters error state when the server returns 500', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )

    const { result } = renderHook(() => useProjectList(), { wrapper: makeWrapper() })
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})
