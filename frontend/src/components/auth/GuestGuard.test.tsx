import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { GuestGuard } from './GuestGuard'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'

function renderRoutes(initialPath = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<GuestGuard />}>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route path="/register" element={<div>Register Page</div>} />
        </Route>
        <Route path="/workspace" element={<div>Workspace</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('GuestGuard', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null })
    localStorage.clear()
  })

  it('renders the guest outlet when the user is not authenticated', () => {
    renderRoutes('/login')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    expect(screen.queryByText('Workspace')).not.toBeInTheDocument()
  })

  it('renders the register route when not authenticated', () => {
    renderRoutes('/register')
    expect(screen.getByText('Register Page')).toBeInTheDocument()
  })

  it('redirects to /workspace when the user is already authenticated', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRoutes('/login')
    expect(screen.getByText('Workspace')).toBeInTheDocument()
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument()
  })

  it('redirects /register to /workspace when authenticated', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRoutes('/register')
    expect(screen.getByText('Workspace')).toBeInTheDocument()
    expect(screen.queryByText('Register Page')).not.toBeInTheDocument()
  })
})
