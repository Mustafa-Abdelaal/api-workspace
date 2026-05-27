import { Navigate, Outlet } from 'react-router-dom'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'

/**
 * Wraps routes that require authentication.
 * Uses token presence as the synchronous gate — useMe() handles async
 * revalidation and calls clearAuth() on 401, which triggers a re-render
 * and causes this component to redirect.
 */
export function ProtectedRoute() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}
