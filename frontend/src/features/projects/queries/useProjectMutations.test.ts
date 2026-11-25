import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects } from '@/test/handlers'
import { useProjectList } from './useProjectList'
import { useCreateProject, useUpdateProject, useDeleteProject } from './useProjectMutations'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'

/**
 * Returns a Wrapper that shares one QueryClient between both hooks rendered in
 * a single `renderHook` call — required for `invalidateQueries` to reach the
 * sibling `useProjectList` cache entry.
 */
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

describe('useCreateProject — cache invalidation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('triggers a projects list re-fetch after a successful create', async () => {
    let fetchCount = 0
    const created: Project = {
      id: 'new-create-id',
      name: 'Brand New Project',
      description: null,
      base_url: null,
      default_auth_type: 'none',
      default_auth_config: null,
      my_role: 'owner',
      my_can_edit: true,
      is_official: false,
      owner_name: 'Test User',
      member_count: 1,
      is_verified: false,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    server.use(
      http.get(`${API}/projects`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockProjects })
      }),
      http.post(`${API}/projects`, () =>
        HttpResponse.json({ data: created }, { status: 201 }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useProjectList(), create: useCreateProject() }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const fetchCountBeforeMutation = fetchCount

    result.current.create.mutate({ name: 'Brand New Project' })
    await waitFor(() => expect(result.current.create.isSuccess).toBe(true))

    // invalidateQueries must have caused a second GET /projects request
    expect(fetchCount).toBeGreaterThan(fetchCountBeforeMutation)
  })
})

describe('useUpdateProject — cache invalidation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('triggers a projects list re-fetch after a successful update', async () => {
    let fetchCount = 0
    server.use(
      http.get(`${API}/projects`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockProjects })
      }),
      http.patch(`${API}/projects/${mockProjects[0].id}`, () =>
        HttpResponse.json({ data: { ...mockProjects[0], name: 'Renamed' } }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useProjectList(), update: useUpdateProject() }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const fetchCountBeforeMutation = fetchCount

    result.current.update.mutate({ id: mockProjects[0].id, payload: { name: 'Renamed' } })
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true))

    expect(fetchCount).toBeGreaterThan(fetchCountBeforeMutation)
  })
})

describe('useDeleteProject — cache invalidation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('triggers a projects list re-fetch after a successful delete', async () => {
    let fetchCount = 0
    server.use(
      http.get(`${API}/projects`, () => {
        fetchCount++
        return HttpResponse.json({ data: mockProjects })
      }),
      http.delete(`${API}/projects/${mockProjects[0].id}`, () =>
        new HttpResponse(null, { status: 204 }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useProjectList(), del: useDeleteProject() }),
      { wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const fetchCountBeforeMutation = fetchCount

    result.current.del.mutate(mockProjects[0].id)
    await waitFor(() => expect(result.current.del.isSuccess).toBe(true))

    expect(fetchCount).toBeGreaterThan(fetchCountBeforeMutation)
  })
})
