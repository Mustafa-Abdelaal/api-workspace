import { Navigate, Outlet } from 'react-router-dom'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'

/**
 * Wraps public-only routes (login, register).
 * Redirects already-authenticated users to /workspace so they never see
 * the auth forms after a session is established.
 * Reads token synchronously from Zustand — no API call, no flicker.
 */
export function GuestGuard() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  if (isAuthenticated) return <Navigate to="/workspace" replace />
  return <Outlet />
}
