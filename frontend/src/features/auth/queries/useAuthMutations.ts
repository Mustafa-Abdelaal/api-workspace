import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { login, logout, me, register } from '../api'
import { ApiError } from '@/lib/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { resetUIStore } from '@/lib/store'
import { useJournalStore } from '@/stores/journalStore'

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useLogin() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const navigate = useNavigate()

  return useMutation({
    mutationFn: login,
    onSuccess: (data) => {
      setAuth(data.token, data.user)
      navigate('/workspace')
    },
  })
}

export function useRegister() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const navigate = useNavigate()

  return useMutation({
    mutationFn: register,
    onSuccess: (data) => {
      setAuth(data.token, data.user)
      toast.success(`Welcome, ${data.user.name} — let's create your first project`)
      navigate('/workspace')
    },
  })
}

export function useLogout() {
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const clearJournal = useJournalStore((s) => s.clearJournal)
  const navigate = useNavigate()
  // Use useQueryClient() — the contextual client injected by QueryClientProvider —
  // NOT the global singleton from queryClient.ts. In tests, renderWithProviders creates
  // a fresh QueryClient per test; the singleton is a different instance and calling
  // singleton.clear() in tests would clear the wrong cache.
  const qc = useQueryClient()

  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      // Clear auth and all cached server state regardless of logout success/failure.
      // A failed logout (e.g., already-expired token) should still sign the user out locally.
      // Also reset per-session UI state (open tabs, active env) and the request journal —
      // otherwise the next person to log in on this machine inherits the previous
      // account's tabs and request history.
      clearAuth()
      resetUIStore()
      clearJournal()
      qc.clear()
      navigate('/login')
    },
  })
}

// ─── Session Query ────────────────────────────────────────────────────────────

/**
 * Silently validates the stored token on cold start.
 * Mount this once at the app root (inside <BrowserRouter> and <QueryClientProvider>).
 * On 401 it calls clearAuth() so the ProtectedRoute redirects to /login.
 * On success it refreshes the stored user object with the latest server data.
 */
export function useMe() {
  const token = useAuthStore((s) => s.token)
  const setUser = useAuthStore((s) => s.setUser)
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const hasHydrated = useHasHydrated()

  const query = useQuery({
    queryKey: ['auth', 'me'] as const,
    queryFn: me,
    enabled: hasHydrated && !!token,
    staleTime: 1000 * 60 * 10, // 10 minutes — avoid hammering /auth/me on every render
    retry: false,              // Don't retry auth failures
  })

  // Sync fresh user data back to the store after a cold-start revalidation.
  // This is a legitimate side-effect (not a fetch) — responding to query state changes.
  useEffect(() => {
    if (query.data) {
      setUser(query.data.user)
    }
  }, [query.data, setUser])

  // Clear auth on 401 so ProtectedRoute can redirect to /login.
  useEffect(() => {
    if (query.isError && query.error instanceof ApiError && query.error.status === 401) {
      clearAuth()
    }
  }, [query.isError, query.error, clearAuth])

  return query
}
