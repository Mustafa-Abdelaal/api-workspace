import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { GuestGuard } from '@/components/auth/GuestGuard'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { useMe } from '@/features/auth/queries/useAuthMutations'
import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { WorkspacePage } from '@/pages/WorkspacePage'

/**
 * Root route tree — must live inside <BrowserRouter> so useNavigate works,
 * and inside <QueryClientProvider> (in main.tsx) so useQuery works.
 * useMe() is mounted here to silently validate the stored token on every
 * cold start and clear auth on 401.
 */
function AppRoutes() {
  useMe()

  return (
    <Routes>
      {/* Public — redirect authenticated users to workspace */}
      <Route element={<GuestGuard />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      {/* Protected — redirect unauthenticated users to login */}
      <Route element={<ProtectedRoute />}>
        <Route path="/workspace" element={<WorkspacePage />} />
      </Route>

      {/* Fallbacks */}
      <Route path="/" element={<Navigate to="/workspace" replace />} />
      {/*
       * Unknown routes go to /login, not /workspace.
       * /login has a GuestGuard that immediately redirects authenticated users
       * to /workspace — so this is a single hop regardless of auth state.
       * Sending to /workspace first would cause a double redirect when logged out
       * (/workspace → ProtectedRoute → /login).
       */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
