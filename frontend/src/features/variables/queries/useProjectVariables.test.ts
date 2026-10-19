import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects, mockVariableOverrides } from '@/test/handlers'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { projectsQueryKey, useProjectList } from '@/features/projects/queries/useProjectList'
import {
  useProjectVariableList,
  useUpsertProjectVariable,
  projectVariableQueryKey,
} from './useProjectVariables'
import type { ProjectVariable } from '@/types/variable'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id

function makeProjectVar(key: string, value: string): ProjectVariable {
  return { id: `pv-${key}`, project_id: PROJECT_ID, key, value, created_at: '', updated_at: '' }
}

/** Shares one QueryClient across both hooks in a single `renderHook` call — required
 * for `invalidateQueries` to reach a sibling hook's cache entry, matching the pattern
 * `useProjectMutations.test.ts` already uses. */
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

describe('useProjectVariableList — baseUrl is reserved', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('filters out a project-variable row literally named baseUrl', async () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('baseUrl', 'https://stray-row.example.com'), makeProjectVar('tenant', 'acme')] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useProjectVariableList(PROJECT_ID))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(result.current.data?.map((v) => v.key)).toEqual(['tenant'])
  })

  it('does not filter a differently-cased or near-miss key (only the exact "baseUrl" is reserved)', async () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('base_url', 'x'), makeProjectVar('BaseUrl', 'y')] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useProjectVariableList(PROJECT_ID))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(result.current.data?.map((v) => v.key).sort()).toEqual(['BaseUrl', 'base_url'])
  })
})

describe('useUpsertProjectVariable — baseUrl redirects to project.base_url', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('PATCHes the project (base_url) instead of creating a project-variables row when the key is baseUrl', async () => {
    let patchedBody: unknown = null
    let createCalled = false
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/${PROJECT_ID}/variables`, () => {
        createCalled = true
        return HttpResponse.json({ data: makeProjectVar('baseUrl', 'https://new.example.com') }, { status: 201 })
      }),
      http.patch(`${API}/projects/${PROJECT_ID}`, async ({ request }) => {
        patchedBody = await request.json()
        return HttpResponse.json({ data: { ...mockProjects[0], base_url: 'https://new.example.com' } })
      }),
    )

    const { result } = renderHookWithProviders(() => useUpsertProjectVariable(PROJECT_ID))

    result.current.mutate({ key: 'baseUrl', value: 'https://new.example.com' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(patchedBody).toEqual({ base_url: 'https://new.example.com' })
    expect(createCalled).toBe(false)
  })

  it('invalidates the projects list, not the project-variables list, after a baseUrl upsert', async () => {
    let projectsFetchCount = 0
    server.use(
      http.get(`${API}/projects`, () => {
        projectsFetchCount++
        return HttpResponse.json({ data: mockProjects })
      }),
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () => HttpResponse.json({ data: [] })),
      http.patch(`${API}/projects/${PROJECT_ID}`, () =>
        HttpResponse.json({ data: { ...mockProjects[0], base_url: 'https://new.example.com' } }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useProjectList(), upsert: useUpsertProjectVariable(PROJECT_ID) }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const before = projectsFetchCount

    result.current.upsert.mutate({ key: 'baseUrl', value: 'https://new.example.com' })
    await waitFor(() => expect(result.current.upsert.isSuccess).toBe(true))

    expect(projectsFetchCount).toBeGreaterThan(before)
  })

  it('still creates/updates a normal project-variables row for any other key', async () => {
    let createdBody: unknown = null
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/${PROJECT_ID}/variables`, async ({ request }) => {
        createdBody = await request.json()
        return HttpResponse.json({ data: makeProjectVar('tenant', 'acme') }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useUpsertProjectVariable(PROJECT_ID))

    result.current.mutate({ key: 'tenant', value: 'acme' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(createdBody).toEqual({ key: 'tenant', value: 'acme' })
  })

  it('invalidates the project-variables list (not the projects list) for a non-reserved key', async () => {
    let variablesFetchCount = 0
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () => {
        variablesFetchCount++
        return HttpResponse.json({ data: [] })
      }),
      http.post(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: makeProjectVar('tenant', 'acme') }, { status: 201 }),
      ),
    )

    const Wrapper = makeSharedWrapper()
    const { result } = renderHook(
      () => ({ list: useProjectVariableList(PROJECT_ID), upsert: useUpsertProjectVariable(PROJECT_ID) }),
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    const before = variablesFetchCount

    result.current.upsert.mutate({ key: 'tenant', value: 'acme' })
    await waitFor(() => expect(result.current.upsert.isSuccess).toBe(true))

    await waitFor(() => expect(variablesFetchCount).toBeGreaterThan(before))
  })
})

// Sanity: the query key helper itself is untouched by any of the above.
describe('projectVariableQueryKey', () => {
  it('is stable and keyed by projectId', () => {
    expect(projectVariableQueryKey('p1')).toEqual(['project-variables', 'p1'])
  })
})

describe('useUpsertProjectVariable — members who may not edit the project (WF-ANY-01)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  function serveProject(canEdit: boolean) {
    const sharedWrites: string[] = []
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], my_role: canEdit ? 'owner' : 'qa', my_can_edit: canEdit }] }),
      ),
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/${PROJECT_ID}/variables`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string }
        sharedWrites.push(body.key)
        return HttpResponse.json({ data: makeProjectVar(body.key, body.value) }, { status: 201 })
      }),
    )
    return sharedWrites
  }

  async function renderUpsert() {
    const rendered = renderHookWithProviders(() => {
      useProjectList()
      return useUpsertProjectVariable(PROJECT_ID)
    })
    await waitFor(() => expect(rendered.queryClient.getQueryData(projectsQueryKey)).toBeDefined())
    return rendered
  }

  it("creates the member's own all-environments override instead of the shared project variable", async () => {
    const sharedWrites = serveProject(false)
    const { result } = await renderUpsert()

    result.current.mutate({ key: 'tenant', value: 'qa-tenant' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(sharedWrites).toEqual([])
    expect(mockVariableOverrides).toHaveLength(1)
    expect(mockVariableOverrides[0]).toMatchObject({ project_id: PROJECT_ID, environment_id: null, key: 'tenant', value: 'qa-tenant' })
  })

  it('still writes the shared project variable for a member who may edit the project', async () => {
    const sharedWrites = serveProject(true)
    const { result } = await renderUpsert()

    result.current.mutate({ key: 'tenant', value: 'team-tenant' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(sharedWrites).toEqual(['tenant'])
    expect(mockVariableOverrides).toEqual([])
  })
})
