import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useUIStore, resetUIStore, loadUIStoreForUser } from '@/lib/store'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockToken, mockAccessToken } from '@/test/handlers'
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
  useAuthStore.getState().setAuth(mockToken, mockAccessToken, mockUser)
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

  // 2026-08-20 UX audit P1-1 — logout used to wipe device preferences (theme, panel
  // widths) alongside the session data, even though those belong to the machine,
  // not the account.
  it('does not clear theme or panel widths on logout', async () => {
    localStorage.setItem('theme', 'light')
    localStorage.setItem('sidebarWidth', '320')
    seedSession()

    const { result } = renderUseLogout()
    await act(async () => {
      result.current.mutate()
    })
    await waitFor(() => expect(result.current.isSuccess || result.current.isError).toBe(true))

    expect(localStorage.getItem('theme')).toBe('light')
    expect(localStorage.getItem('sidebarWidth')).toBe('320')
  })

  // 2026-08-20 UX audit P1-1 — a returning user's own tabs used to be deleted outright
  // on logout; they must survive so logging back in restores the working set instead
  // of dropping the user onto a first-run empty state.
  it("preserves this user's own tabs across a logout/login cycle", async () => {
    useAuthStore.getState().setAuth(mockToken, mockAccessToken, mockUser)
    loadUIStoreForUser(mockUser.id)
    useUIStore.getState().openTab({ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' })
    expect(useUIStore.getState().openTabs).toHaveLength(1)

    const { result } = renderUseLogout()
    await act(async () => {
      result.current.mutate()
    })
    await waitFor(() => expect(result.current.isSuccess || result.current.isError).toBe(true))

    // Cleared in memory immediately — the next person on this machine shouldn't see it.
    expect(useUIStore.getState().openTabs).toEqual([])

    // But recoverable for the same user on their next login.
    loadUIStoreForUser(mockUser.id)
    expect(useUIStore.getState().openTabs).toHaveLength(1)
    expect(useUIStore.getState().openTabs[0].id).toBe('ep-1')
  })

  // Same rationale/pattern as recentEndpoints/openTabs above — a favorite is a
  // per-user, per-machine-namespaced pin, not session data to discard outright.
  it("preserves this user's own favorite endpoints across a logout/login cycle", async () => {
    useAuthStore.getState().setAuth(mockToken, mockAccessToken, mockUser)
    loadUIStoreForUser(mockUser.id)
    useUIStore.getState().toggleFavoriteEndpoint({
      endpointId: 'ep-1',
      projectId: 'proj-1',
      method: 'GET',
      name: 'List tasks',
      path: '/tasks',
    })
    expect(useUIStore.getState().favoriteEndpoints).toHaveLength(1)

    const { result } = renderUseLogout()
    await act(async () => {
      result.current.mutate()
    })
    await waitFor(() => expect(result.current.isSuccess || result.current.isError).toBe(true))

    expect(useUIStore.getState().favoriteEndpoints).toEqual([])

    loadUIStoreForUser(mockUser.id)
    expect(useUIStore.getState().favoriteEndpoints).toHaveLength(1)
    expect(useUIStore.getState().favoriteEndpoints[0].endpointId).toBe('ep-1')
  })
})
