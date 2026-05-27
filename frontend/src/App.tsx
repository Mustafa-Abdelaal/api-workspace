import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { GuestGuard } from '@/components/auth/GuestGuard'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { useMe } from '@/features/auth/queries/useAuthMutations'
import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'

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
        <Route
          path="/workspace"
          element={
            <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
              Workspace — coming soon
            </div>
          }
        />
      </Route>

      {/* Fallbacks */}
      <Route path="/" element={<Navigate to="/workspace" replace />} />
      <Route path="*" element={<Navigate to="/workspace" replace />} />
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
