import { useCallback, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { login, logout, me, register } from '../api'
import { endIamSession, signInWithIam } from '../iamSignIn'
import type { AuthResponse } from '@/types/auth'
import { onSessionEnd } from '@/lib/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { loadUIStoreForUser, clearSessionOnLogout } from '@/lib/store'
import { useJournalStore } from '@/stores/journalStore'

// ─── Mutations ───────────────────────────────────────────────────────────────

interface UseLoginOptions {
  /**
   * Runs after the server accepts the sign-in and before the session is set (the login
   * stage's success light, ADR-023 §3.7). The request stays pending meanwhile; a failure
   * here never blocks the sign-in.
   */
  onBeforeEnter?: () => Promise<void>
}

/** What a sign-in does with the server's answer, whichever way the person signed in. */
function useEnterSession({ onBeforeEnter }: UseLoginOptions, isIamSession = false) {
  const setAuth = useAuthStore((s) => s.setAuth)
  const navigate = useNavigate()

  return async (data: AuthResponse) => {
    await onBeforeEnter?.().catch(() => undefined)
    setAuth(data.token, data.access_token, data.user, isIamSession)
    // Restore this user's own tabs/active-tab (2026-08-20 UX audit P1-1) — if this
    // machine still has a leftover session from a *different* account, this replaces
    // it in memory rather than leaving it visible under the newly-logged-in user.
    loadUIStoreForUser(data.user.id)
    navigate('/workspace')
  }
}

export function useLogin(options: UseLoginOptions = {}) {
  const enterSession = useEnterSession(options)

  return useMutation({ mutationFn: login, onSuccess: enterSession })
}

/** Login with iSupply (ADR 040): the sign-in window, then the server-side code exchange. */
export function useIamLogin(options: UseLoginOptions = {}) {
  const enterSession = useEnterSession(options, true)

  return useMutation({ mutationFn: signInWithIam, onSuccess: enterSession })
}

export function useRegister() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const navigate = useNavigate()

  return useMutation({
    mutationFn: register,
    onSuccess: (data) => {
      setAuth(data.token, data.access_token, data.user)
      loadUIStoreForUser(data.user.id)
      toast.success(`Welcome, ${data.user.name} — let's create your first project`)
      navigate('/workspace')
    },
  })
}

/** Everything leaving a session does, however it ends. */
function useClearSession() {
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const clearJournal = useJournalStore((s) => s.clearJournal)
  // Use useQueryClient() — the contextual client injected by QueryClientProvider —
  // NOT the global singleton from queryClient.ts. In tests, renderWithProviders creates
  // a fresh QueryClient per test; the singleton is a different instance and calling
  // singleton.clear() in tests would clear the wrong cache.
  const qc = useQueryClient()

  return useCallback(() => {
    // clearSessionOnLogout() clears this browser's in-memory working set and
    // account-scoped data (active environment, legacy browser-only globals) for multi-user
    // hygiene, but — unlike the old resetUIStore() call — leaves this user's own
    // tabs and device preferences (theme, panel widths) alone, so logging back in
    // restores them instead of dropping a returning user onto a first-run empty
    // state (2026-08-20 UX audit P1-1).
    clearAuth()
    clearSessionOnLogout()
    clearJournal()
    qc.clear()
  }, [clearAuth, clearJournal, qc])
}

export function useLogout() {
  const clearSession = useClearSession()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: logout,
    onSettled: (data) => {
      // Clear auth and all cached server state regardless of logout success/failure.
      // A failed logout (e.g., already-expired token) should still sign the user out locally.
      clearSession()
      navigate('/login')
      // Only after the session is gone here: in the browser this leaves the app.
      if (data?.iam_logout_url) endIamSession(data.iam_logout_url)
    },
  })
}

/**
 * Signs the user out when any API call answers 401, and says why — otherwise the Login screen
 * just appears. ProtectedRoute does the redirect once the token is gone. Mount once at the app
 * root. The fixed toast id keeps a second 401 from stacking another toast.
 */
export function useSessionEndHandler() {
  const clearSession = useClearSession()

  useEffect(
    () =>
      onSessionEnd(({ message, reason }) => {
        const signedIn = useAuthStore.getState().token !== null
        if (!signedIn && !reason) return
        if (signedIn) clearSession()
        toast.info(reason ? message : 'Your session expired. Sign in again.', { id: 'session-expired' })
      }),
    [clearSession],
  )
}

// ─── Session Query ────────────────────────────────────────────────────────────

/**
 * Validates the stored token on cold start.
 * Mount this once at the app root (inside <BrowserRouter> and <QueryClientProvider>).
 * A rejected token is handled by useSessionEndHandler(), like any other call's 401.
 * On success it refreshes the stored user object with the latest server data.
 */
export function useMe() {
  const token = useAuthStore((s) => s.token)
  const setUser = useAuthStore((s) => s.setUser)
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

  return query
}
