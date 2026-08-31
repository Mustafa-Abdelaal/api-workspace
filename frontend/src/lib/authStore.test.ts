import { beforeEach, describe, expect, it } from 'vitest'
import { selectIsAuthenticated, useAuthStore } from './authStore'
import type { User } from '@/types/auth'

const mockUser: User = {
  id: '01JRTEST000000USER00000001',
  name: 'Test User',
  email: 'test@example.com',
  is_admin: false,
  must_change_password: false,
  created_at: '2026-01-01T00:00:00.000000Z',
}

describe('authStore', () => {
  beforeEach(() => {
    // Reset in-memory state and wipe localStorage so persist state doesn't leak
    useAuthStore.setState({ token: null, accessToken: null, user: null })
    localStorage.clear()
  })

  it('initializes with null token, accessToken, and user', () => {
    const { token, accessToken, user } = useAuthStore.getState()
    expect(token).toBeNull()
    expect(accessToken).toBeNull()
    expect(user).toBeNull()
  })

  // ── setAuth ──────────────────────────────────────────────────────────────

  describe('setAuth', () => {
    it('stores the token, accessToken, and user', () => {
      useAuthStore.getState().setAuth('tok-abc123', 'access-abc123', mockUser)
      const { token, accessToken, user } = useAuthStore.getState()
      expect(token).toBe('tok-abc123')
      expect(accessToken).toBe('access-abc123')
      expect(user).toEqual(mockUser)
    })

    it('overwrites a previously stored token on re-login', () => {
      useAuthStore.getState().setAuth('old-token', 'old-access', mockUser)
      useAuthStore.getState().setAuth('new-token', 'new-access', { ...mockUser, name: 'New Name' })
      expect(useAuthStore.getState().token).toBe('new-token')
      expect(useAuthStore.getState().accessToken).toBe('new-access')
      expect(useAuthStore.getState().user?.name).toBe('New Name')
    })
  })

  // ── setUser ───────────────────────────────────────────────────────────────

  describe('setUser', () => {
    it('updates the user without touching the token', () => {
      useAuthStore.setState({ token: 'existing-token', accessToken: 'existing-access', user: mockUser })
      const refreshed = { ...mockUser, name: 'Refreshed Name' }
      useAuthStore.getState().setUser(refreshed)
      expect(useAuthStore.getState().token).toBe('existing-token')
      expect(useAuthStore.getState().accessToken).toBe('existing-access')
      expect(useAuthStore.getState().user?.name).toBe('Refreshed Name')
    })
  })

  // ── clearAuth ─────────────────────────────────────────────────────────────

  describe('clearAuth', () => {
    it('resets token, accessToken, and user to null', () => {
      useAuthStore.setState({ token: 'some-token', accessToken: 'some-access', user: mockUser })
      useAuthStore.getState().clearAuth()
      const { token, accessToken, user } = useAuthStore.getState()
      expect(token).toBeNull()
      expect(accessToken).toBeNull()
      expect(user).toBeNull()
    })
  })

  // ── selectIsAuthenticated ─────────────────────────────────────────────────

  describe('selectIsAuthenticated', () => {
    it('returns false when token is null', () => {
      useAuthStore.setState({ token: null, user: null })
      expect(selectIsAuthenticated(useAuthStore.getState())).toBe(false)
    })

    it('returns true when a token is present', () => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      expect(selectIsAuthenticated(useAuthStore.getState())).toBe(true)
    })

    it('returns false after clearAuth', () => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      useAuthStore.getState().clearAuth()
      expect(selectIsAuthenticated(useAuthStore.getState())).toBe(false)
    })
  })
})
