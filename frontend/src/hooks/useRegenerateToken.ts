import { useMutation } from '@tanstack/react-query'
import { regenerateToken } from '@/features/auth/api'
import { useAuthStore } from '@/lib/authStore'

export function useRegenerateToken() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const user = useAuthStore((s) => s.user)

  return useMutation({
    mutationFn: regenerateToken,
    onSuccess: (data) => {
      if (user) {
        setAuth(data.token, user)
      }
    },
  })
}
