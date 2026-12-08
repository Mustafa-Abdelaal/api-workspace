import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useUIStore } from '@/lib/store'
import { GuestGuard } from '@/components/auth/GuestGuard'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { ToastEffects } from '@/components/ToastEffects'
import { useMe, useSessionEndHandler } from '@/features/auth/queries/useAuthMutations'
import { LoginPage } from '@/pages/LoginPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { WorkspacePage } from '@/pages/WorkspacePage'
import { ProfilePage } from '@/pages/ProfilePage'
import { AdminUsersPage } from '@/pages/AdminUsersPage'
import { AdminProjectsPage } from '@/pages/AdminProjectsPage'
import { ActivatePasswordPage } from '@/pages/ActivatePasswordPage'

function AppRoutes() {
  useSessionEndHandler()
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
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/admin/projects" element={<AdminProjectsPage />} />
        <Route path="/activate-password" element={<ActivatePasswordPage />} />
      </Route>

      {/* Fallbacks */}
      <Route path="/" element={<Navigate to="/workspace" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

export default function App() {
  // Follows the app's Duelist/Wanderer toggle, not the OS setting, so a toast never lands
  // light on the dark workspace (or the reverse).
  const theme = useUIStore((s) => s.theme)
  return (
    <BrowserRouter>
      {/* Rendered before AppRoutes so its mount effect (subscribing to sonner's toast
          store) runs before any nested route's own first-effect toast call — on a
          genuine hard page load, a toast fired from a route's very first render (e.g.
          AdminUsersPage's non-admin redirect notice) would otherwise be silently
          dropped, since passive effects fire in tree order and AppRoutes' subtree used
          to come first. `position: fixed` means this reorder doesn't move where it
          renders on screen. */}
      <Toaster
        position="bottom-right"
        theme={theme}
        richColors
        // sonner's light success green is 4.26:1 on its own background; darken the text (light theme only).
        className="data-[sonner-theme=light]:[--success-text:hsl(140,100%,20%)]!"
      />
      <ToastEffects />
      <AppRoutes />
    </BrowserRouter>
  )
}
