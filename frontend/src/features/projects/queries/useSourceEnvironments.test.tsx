import { beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { useDeleteEnvironment, useRenameEnvironment } from '@/features/variables/queries/useEnvironments'
import { sourceEnvironmentsQueryKey, useSourceEnvironments } from './useSourceEnvironments'

const API = 'http://localhost:8000/api'
const PROJECT = '01JRTEST000000PROJ0000001'

/** Keeps unobserved queries in the cache (the shared test client collects them at once), so a
 *  query invalidated while nothing observes it is still there when an observer mounts again. */
function makeClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return { queryClient, wrapper }
}

function contract(id: string, envId: string, name: string) {
  return { id, environment: { id: envId, name }, source: null, summary: null, synced_at: '2026-10-04T10:00:00.000000Z' }
}

describe('useSourceEnvironments', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('refetches on mount after the endpoint list was invalidated while nothing observed it', async () => {
    let contracts = [contract('c-dev', 'env-dev', 'development')]
    server.use(
      http.get(`${API}/projects/:projectId/source-environments`, () => HttpResponse.json({ data: { contracts, endpoints: [] } })),
    )
    const { queryClient, wrapper } = makeClient()

    const first = renderHook(() => useSourceEnvironments(PROJECT), { wrapper })
    await waitFor(() => expect(first.result.current.data?.contracts).toHaveLength(1))
    first.unmount()

    // A staging push lands while the project is collapsed; selecting it invalidates its endpoints.
    contracts = [...contracts, contract('c-staging', 'env-staging', 'staging')]
    await act(() => queryClient.invalidateQueries({ queryKey: endpointListQueryKey(PROJECT) }))

    const second = renderHook(() => useSourceEnvironments(PROJECT), { wrapper })
    await waitFor(() => expect(second.result.current.data?.contracts).toHaveLength(2))
  })

  it('never fetches when disabled with a null project', async () => {
    let calls = 0
    server.use(
      http.get(`${API}/projects/:projectId/source-environments`, () => {
        calls++
        return HttpResponse.json({ data: { contracts: [], endpoints: [] } })
      }),
    )
    const { wrapper } = makeClient()
    const { result } = renderHook(() => useSourceEnvironments(null), { wrapper })
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(result.current.fetchStatus).toBe('idle')
    expect(calls).toBe(0)
  })

  it.each([
    ['deleting', () => useDeleteEnvironment(PROJECT), (m: ReturnType<typeof useDeleteEnvironment>) => m.mutate('env-dev')],
    ['renaming', () => useRenameEnvironment(PROJECT), (m: ReturnType<typeof useRenameEnvironment>) => m.mutate({ id: 'env-dev', name: 'dev' })],
  ] as const)('invalidates presence after %s an environment, whose name and contract it carries', async (_, hook, act_) => {
    server.use(
      http.delete(`${API}/environments/:envId`, () => new HttpResponse(null, { status: 204 })),
      http.put(`${API}/environments/:envId`, () =>
        HttpResponse.json({ data: { id: 'env-dev', project_id: PROJECT, name: 'dev', is_active: false, created_at: '', updated_at: '' } }),
      ),
      http.patch(`${API}/environments/:envId`, () =>
        HttpResponse.json({ data: { id: 'env-dev', project_id: PROJECT, name: 'dev', is_active: false, created_at: '', updated_at: '' } }),
      ),
    )
    const { queryClient, wrapper } = makeClient()
    queryClient.setQueryData(sourceEnvironmentsQueryKey(PROJECT), { contracts: [], endpoints: [] })

    const { result } = renderHook(hook as () => never, { wrapper })
    act(() => (act_ as (m: never) => void)(result.current))

    await waitFor(() => expect(queryClient.getQueryState(sourceEnvironmentsQueryKey(PROJECT))?.isInvalidated).toBe(true))
  })
})
