import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects } from '@/test/handlers'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useDeleteIntegrationContract } from './useProjectIntegrationMutations'
import { useIntegrationReadiness } from './useIntegrationReadiness'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function makeSharedWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

describe('useDeleteIntegrationContract — cache invalidation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('refetches the folders and Resources a removal can delete (ADR 037 §5)', async () => {
    let folderGets = 0
    let resourceGets = 0
    server.use(
      http.get(`${API}/projects/${projectId}/folders`, () => {
        folderGets++
        return HttpResponse.json({ data: [] })
      }),
      http.get(`${API}/projects/${projectId}/resources`, () => {
        resourceGets++
        return HttpResponse.json({ data: [] })
      }),
      http.delete(`${API}/integrations/int-1/contracts/con-1`, () => new HttpResponse(null, { status: 204 })),
    )
    const { result } = renderHook(
      () => ({ folders: useFolderList(projectId), resources: useResourceList(projectId), remove: useDeleteIntegrationContract(projectId) }),
      { wrapper: makeSharedWrapper() },
    )
    await waitFor(() => expect(result.current.folders.isSuccess && result.current.resources.isSuccess).toBe(true))
    const [foldersBefore, resourcesBefore] = [folderGets, resourceGets]

    await act(async () => {
      await result.current.remove.mutateAsync({ integrationId: 'int-1', contractId: 'con-1' })
    })

    await waitFor(() => expect(folderGets).toBe(foldersBefore + 1))
    await waitFor(() => expect(resourceGets).toBe(resourcesBefore + 1))
  })

  it('refetches the readiness report, which may read the contract just removed', async () => {
    let readinessGets = 0
    server.use(
      http.get(`${API}/integrations/int-1/readiness`, () => {
        readinessGets++
        return HttpResponse.json({ data: null })
      }),
      http.delete(`${API}/integrations/int-1/contracts/con-1`, () => new HttpResponse(null, { status: 204 })),
    )
    const { result } = renderHook(
      () => ({
        readiness: useIntegrationReadiness(projectId, 'int-1', '2026-11-24T09:30:00.000000Z'),
        remove: useDeleteIntegrationContract(projectId),
      }),
      { wrapper: makeSharedWrapper() },
    )
    await waitFor(() => expect(result.current.readiness.isSuccess).toBe(true))
    const before = readinessGets

    await act(async () => {
      await result.current.remove.mutateAsync({ integrationId: 'int-1', contractId: 'con-1' })
    })

    await waitFor(() => expect(readinessGets).toBe(before + 1))
  })
})
