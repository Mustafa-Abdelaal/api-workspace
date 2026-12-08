import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useUIStore, resetUIStore, loadUIStoreForUser } from '@/lib/store'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockToken, mockAccessToken } from '@/test/handlers'
import { apiFetch } from '@/lib/api'
import { useLogout, useMe, useSessionEndHandler } from './useAuthMutations'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

const API = 'http://localhost:8000/api'

function renderUseMe() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  // Both are mounted at the app root: the handler is what acts on useMe's 401.
  return renderHook(
    () => {
      useSessionEndHandler()
      return useMe()
    },
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    },
  )
}

function renderSessionEndHandler() {
  const queryClient = new QueryClient()
  queryClient.setQueryData(['projects'], ['cached'])
  renderHook(() => useSessionEndHandler(), {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  })
  return queryClient
}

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

describe('useMe', () => {
  beforeEach(() => {
    vi.mocked(toast.info).mockClear()
    useAuthStore.getState().clearAuth()
  })

  it('signs out and says the session expired when the stored token is rejected', async () => {
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })))
    useAuthStore.getState().setAuth(mockToken, mockAccessToken, mockUser)

    renderUseMe()

    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(toast.info).toHaveBeenCalledWith('Your session expired. Sign in again.', { id: 'session-expired' })
  })

  it('keeps the session and says nothing when the server errors for another reason', async () => {
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })))
    useAuthStore.getState().setAuth(mockToken, mockAccessToken, mockUser)

    const { result } = renderUseMe()

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(useAuthStore.getState().token).toBe(mockToken)
    expect(toast.info).not.toHaveBeenCalled()
  })
})

describe('useSessionEndHandler', () => {
  const ENDED = { message: 'Signed out: iSupply access ended', reason: 'iam_session_ended' }

  beforeEach(() => {
    vi.mocked(toast.info).mockClear()
    useAuthStore.getState().setAuth(mockToken, mockAccessToken, mockUser)
  })

  it('signs out from any call, drops the cached data and shows the iSupply reason', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json(ENDED, { status: 401 })))
    const queryClient = renderSessionEndHandler()

    await expect(apiFetch('/projects')).rejects.toMatchObject({ status: 401 })

    expect(useAuthStore.getState().token).toBeNull()
    expect(queryClient.getQueryData(['projects'])).toBeUndefined()
    expect(toast.info).toHaveBeenCalledWith(ENDED.message, { id: 'session-expired' })
  })

  it('says nothing about expiry when the rejected call is the log out the user chose', async () => {
    server.use(http.post(`${API}/auth/logout`, () => HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })))
    renderSessionEndHandler()

    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined)

    expect(toast.info).not.toHaveBeenCalled()
  })

  it('shows the reason even when a plain 401 signed the user out first', async () => {
    server.use(
      http.get(`${API}/teams`, () => HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })),
      http.get(`${API}/projects`, () => HttpResponse.json(ENDED, { status: 401 })),
    )
    renderSessionEndHandler()

    await apiFetch('/teams').catch(() => undefined)
    await apiFetch('/teams').catch(() => undefined)
    await apiFetch('/projects').catch(() => undefined)

    expect(vi.mocked(toast.info).mock.calls.map(([text]) => text)).toEqual([
      'Your session expired. Sign in again.',
      ENDED.message,
    ])
  })

  it('leaves a newer session alone when an old token’s answer arrives late', async () => {
    server.use(
      http.get(`${API}/projects`, () => {
        useAuthStore.getState().setAuth('newer-token', mockAccessToken, mockUser)
        return HttpResponse.json(ENDED, { status: 401 })
      }),
    )
    renderSessionEndHandler()

    await apiFetch('/projects').catch(() => undefined)

    expect(useAuthStore.getState().token).toBe('newer-token')
    expect(toast.info).not.toHaveBeenCalled()
  })
})
