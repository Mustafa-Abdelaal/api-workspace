import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './ProtectedRoute'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'

function renderRoutes(initialPath = '/workspace') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/workspace" element={<div>Protected Content</div>} />
        </Route>
        <Route path="/login" element={<div>Login Page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    localStorage.clear()
  })

  it('redirects to /login when the user is not authenticated', () => {
    renderRoutes('/workspace')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument()
  })

  it('renders the protected outlet when authenticated', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRoutes('/workspace')
    expect(screen.getByText('Protected Content')).toBeInTheDocument()
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument()
  })

  it('redirects after token is cleared (logout simulation)', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    const { rerender } = renderRoutes('/workspace')
    expect(screen.getByText('Protected Content')).toBeInTheDocument()

    // Simulate logout clearing the token
    useAuthStore.getState().clearAuth()
    rerender(
      <MemoryRouter initialEntries={['/workspace']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/workspace" element={<div>Protected Content</div>} />
          </Route>
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('Login Page')).toBeInTheDocument()
  })
})
