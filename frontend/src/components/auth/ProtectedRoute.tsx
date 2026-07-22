import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'

/**
 * Wraps routes that require authentication.
 * Uses token presence as the synchronous gate — useMe() handles async
 * revalidation and calls clearAuth() on 401, which triggers a re-render
 * and causes this component to redirect.
 */
export function ProtectedRoute() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const user = useAuthStore((s) => s.user)
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // A member provisioned by a project owner still holds their generated
  // temp password until they set their own — nothing else in the app is
  // reachable until they do.
  if (user?.must_change_password && location.pathname !== '/activate-password') {
    return <Navigate to="/activate-password" replace />
  }

  if (!user?.must_change_password && location.pathname === '/activate-password') {
    return <Navigate to="/workspace" replace />
  }

  return <Outlet />
}
