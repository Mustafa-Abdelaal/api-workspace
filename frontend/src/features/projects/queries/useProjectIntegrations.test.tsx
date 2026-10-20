import { beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, syncedProjectIntegrationsHandler } from '@/test/handlers'
import type { ProjectIntegration } from '@/types/project'
import { projectIntegrationsQueryKey, useIsSourceManaged } from './useProjectIntegrations'

const API = 'http://localhost:8000/api'
const PROJECT = '01JRTEST000000PROJ0000001'

const integration: ProjectIntegration = {
  id: '01JRTEST000000INTEGRATION1',
  project_id: PROJECT,
  key: 'pms',
  token_last_four: 'wxyz',
  last_synced_at: null,
  last_status: null,
  last_summary: null,
  last_source: null,
  last_error: null,
  created_at: '2026-09-28T00:00:00.000000Z',
  updated_at: '2026-09-28T00:00:00.000000Z',
}

/** A client whose integrations cache is seeded, so every case asserts against a settled list. */
function makeClient(integrations?: ProjectIntegration[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } })
  if (integrations) queryClient.setQueryData(projectIntegrationsQueryKey(PROJECT), integrations)
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return wrapper
}

const imported = { project_id: PROJECT, source: { key: 'GET /users', removed_at: null } }
const handMade = { project_id: PROJECT, source: null }

describe('useIsSourceManaged (ADR 038 §1)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('is true for an imported row in a project with an integration', () => {
    const { result } = renderHook(() => useIsSourceManaged(imported), { wrapper: makeClient([integration]) })
    expect(result.current).toBe(true)
  })

  it('is false for a hand-made row in a project with an integration', () => {
    const { result } = renderHook(() => useIsSourceManaged(handMade), { wrapper: makeClient([integration]) })
    expect(result.current).toBe(false)
  })

  it('is false for an imported row in a project without an integration', () => {
    const { result } = renderHook(() => useIsSourceManaged(imported), { wrapper: makeClient([]) })
    expect(result.current).toBe(false)
  })

  it('is false while the integrations are loading, then true once they arrive', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    server.use(
      http.get(`${API}/projects/:projectId/integrations`, async () => {
        await gate
        return HttpResponse.json({ data: [integration] })
      }),
    )
    const { result } = renderHook(() => useIsSourceManaged(imported), { wrapper: makeClient() })
    expect(result.current).toBe(false)
    release()
    await waitFor(() => expect(result.current).toBe(true))
  })

  it('reads the project\'s integrations from the API', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const { result } = renderHook(() => useIsSourceManaged(imported), { wrapper: makeClient() })
    await waitFor(() => expect(result.current).toBe(true))
  })
})
