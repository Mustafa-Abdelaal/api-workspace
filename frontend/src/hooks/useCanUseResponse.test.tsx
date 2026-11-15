import { beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints } from '@/test/handlers'
import { projectIntegrationsQueryKey } from '@/features/projects/queries/useProjectIntegrations'
import type { WorkspaceTab } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'
import type { ProjectIntegration } from '@/types/project'
import type { ExecutionResponse } from '@/types/execution'
import { useCanUseResponse } from './useCanUseResponse'

const TAB: WorkspaceTab = { type: 'endpoint', id: 'cur-tab', endpointId: mockEndpoints[0].id, projectId: mockEndpoints[0].project_id }
const ENDPOINT: Endpoint = { ...mockEndpoints[0], resource_id: null, source: null }

function jsonResponse(overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return { status: 200, statusText: 'OK', headers: {}, body: '{"id":1}', durationMs: 5, ...overrides }
}

/** A response on the tab; `sent` also records the request the tab sent (a saved Example's own response has none). */
function seed(tabId: string, response: ExecutionResponse, sent = true) {
  useExecutionStore.getState().setSuccess(tabId, response)
  if (sent) useExecutionStore.getState().setLastExecutedRequest(tabId, { method: 'GET', url: '/x', headers: {}, body: null })
}

function canUse(tab: WorkspaceTab | undefined, endpoint: Endpoint | null, canEdit = true, integrations?: ProjectIntegration[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } })
  if (integrations && endpoint) queryClient.setQueryData(projectIntegrationsQueryKey(endpoint.project_id), integrations)
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return renderHook(() => useCanUseResponse(tab, endpoint, canEdit), { wrapper }).result.current
}

describe('useCanUseResponse', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('is true for a JSON 2xx on an editable, unsynced endpoint with no Resource', () => {
    seed(TAB.id, jsonResponse())
    expect(canUse(TAB, ENDPOINT)).toBe(true)
  })

  it('is false before any response lands', () => {
    expect(canUse(TAB, ENDPOINT)).toBe(false)
  })

  it('is false for a member who cannot edit', () => {
    seed(TAB.id, jsonResponse())
    expect(canUse(TAB, ENDPOINT, false)).toBe(false)
  })

  it('is false when the endpoint already has a Resource', () => {
    seed(TAB.id, jsonResponse())
    expect(canUse(TAB, { ...ENDPOINT, resource_id: 'res-1' })).toBe(false)
  })

  it('is false for a non-2xx response', () => {
    seed(TAB.id, jsonResponse({ status: 401, statusText: 'Unauthorized' }))
    expect(canUse(TAB, ENDPOINT)).toBe(false)
  })

  it('is false for a body with no JSON shape', () => {
    seed(TAB.id, jsonResponse({ body: '<html></html>', headers: { 'content-type': 'text/html' } }))
    expect(canUse(TAB, ENDPOINT)).toBe(false)
  })

  it('is false on a History tab', () => {
    const history: WorkspaceTab = { ...TAB, type: 'history', id: 'history:e1' }
    seed(history.id, jsonResponse())
    expect(canUse(history, ENDPOINT)).toBe(false)
  })

  it('is false for the response a saved Example opened with, and true once that tab has sent', () => {
    const example: WorkspaceTab = { ...TAB, type: 'example', id: 'example:x1', exampleId: 'x1' }
    seed(example.id, jsonResponse(), false)
    expect(canUse(example, ENDPOINT)).toBe(false)
    seed(example.id, jsonResponse(), true)
    expect(canUse(example, ENDPOINT)).toBe(true)
  })

  it('is false for a synced endpoint in a project with an integration, true when the project has none', () => {
    seed(TAB.id, jsonResponse())
    const synced = { ...ENDPOINT, source: { key: 'GET /users', removed_at: null } } as unknown as Endpoint
    const integration = { id: 'i1', project_id: synced.project_id, key: 'pms' } as ProjectIntegration
    expect(canUse(TAB, synced, true, [integration])).toBe(false)
    expect(canUse(TAB, synced, true, [])).toBe(true)
  })
})
