import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { regenerateToken } from '@/features/auth/api'
import { toastApiError } from '@/lib/toastError'
import { useAuthStore } from '@/lib/authStore'

export function useRegenerateToken() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const user = useAuthStore((s) => s.user)

  return useMutation({
    mutationFn: regenerateToken,
    onSuccess: (data) => {
      if (user) {
        setAuth(data.token, data.access_token, user)
      }
      toast.info('New token generated — save it now', { duration: 6000 })
    },
    onError: (error) => { toastApiError(error) },
  })
}
