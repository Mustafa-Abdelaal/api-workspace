import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockToken } from '@/test/handlers'
import { useLogout } from './useAuthMutations'

function renderUseLogout() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  return renderHook(() => useLogout(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    ),
  })
}

function seedSession() {
  useAuthStore.getState().setAuth(mockToken, mockUser)
  useUIStore.setState({
    openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' }],
    activeTabId: 'ep-1',
    activeEnvironmentId: 'env-1',
  })
  useJournalStore.getState().addEntry({
    id: 'entry-1',
    endpointName: 'Get widget',
    endpointId: 'ep-1',
    method: 'GET',
    url: 'https://api.example.com/widget',
    status: 200,
    durationMs: 42,
    timestamp: '2026-01-01T00:00:00.000Z',
    request: { method: 'GET', url: 'https://api.example.com/widget', headers: {}, body: null },
    response: { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 42 },
  })
}

describe('useLogout', () => {
  beforeEach(() => {
    resetUIStore()
    resetJournalStore()
    useAuthStore.getState().clearAuth()
  })

  it('clears open tabs, active environment, and the request journal on settle', async () => {
    seedSession()
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useJournalStore.getState().entries).toHaveLength(1)

    const { result } = renderUseLogout()

    await act(async () => {
      result.current.mutate()
    })

    await waitFor(() => expect(result.current.isSuccess || result.current.isError).toBe(true))

    expect(useUIStore.getState().openTabs).toEqual([])
    expect(useUIStore.getState().activeTabId).toBeNull()
    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
    expect(useJournalStore.getState().entries).toEqual([])
    expect(useAuthStore.getState().token).toBeNull()
  })
})
