import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/types/auth'

// Single source of truth for the localStorage key used by both the persist
// middleware and api.ts's token reader. Import this constant wherever the key
// is referenced — never repeat the string literal.
export const AUTH_STORAGE_KEY = 'auth-storage'

export interface AuthState {
  token: string | null
  // The exact personal_access_tokens.token column value (no id| prefix, no hashing) —
  // shown on /profile as-is, since it's what AuthService::resolveUserFromToken() matches
  // against for login-by-token. Distinct from `token`, the Sanctum bearer credential
  // sent on every request's Authorization header.
  accessToken: string | null
  user: User | null
  setAuth: (token: string, accessToken: string, user: User) => void
  setUser: (user: User) => void
  clearAuth: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      accessToken: null,
      user: null,
      setAuth: (token, accessToken, user) => set({ token, accessToken, user }),
      setUser: (user) => set({ user }),
      clearAuth: () => set({ token: null, accessToken: null, user: null }),
    }),
    {
      name: AUTH_STORAGE_KEY,
    },
  ),
)

// Selector: derive auth status from token presence
export const selectIsAuthenticated = (state: AuthState): boolean => state.token !== null
