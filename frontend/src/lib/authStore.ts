import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/types/auth'

// Single source of truth for the localStorage key used by both the persist
// middleware and api.ts's token reader. Import this constant wherever the key
// is referenced — never repeat the string literal.
export const AUTH_STORAGE_KEY = 'auth-storage'

export interface AuthState {
  token: string | null
  user: User | null
  setAuth: (token: string, user: User) => void
  setUser: (user: User) => void
  clearAuth: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setAuth: (token, user) => set({ token, user }),
      setUser: (user) => set({ user }),
      clearAuth: () => set({ token: null, user: null }),
    }),
    {
      name: AUTH_STORAGE_KEY,
    },
  ),
)

// Selector: derive auth status from token presence
export const selectIsAuthenticated = (state: AuthState): boolean => state.token !== null
