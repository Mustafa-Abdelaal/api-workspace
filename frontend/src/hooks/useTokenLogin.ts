import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/lib/authStore'
import { BASE_URL } from '@/lib/api'
import type { User } from '@/types/auth'

export function useTokenLogin() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const navigate = useNavigate()
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loginWithToken(token: string) {
    const trimmed = token.trim()
    if (!trimmed) {
      setError('Token cannot be empty.')
      return
    }
    setIsPending(true)
    setError(null)
    try {
      const response = await fetch(`${BASE_URL}/auth/me`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${trimmed}`,
        },
      })
      if (response.status === 401) {
        setError('Invalid token. Please check and try again.')
        return
      }
      if (!response.ok) {
        setError('Failed to validate token.')
        return
      }
      const data = (await response.json()) as { user: User }
      setAuth(trimmed, data.user)
      navigate('/workspace')
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setIsPending(false)
    }
  }

  return { loginWithToken, isPending, error }
}
