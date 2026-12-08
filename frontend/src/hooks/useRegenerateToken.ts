import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { regenerateToken } from '@/features/auth/api'
import { toastApiError } from '@/lib/toastError'
import { useAuthStore } from '@/lib/authStore'

export function useRegenerateToken() {
  const setAuth = useAuthStore((s) => s.setAuth)
  const user = useAuthStore((s) => s.user)
  const isIamSession = useAuthStore((s) => s.isIamSession)

  return useMutation({
    mutationFn: regenerateToken,
    onSuccess: (data) => {
      if (user) {
        setAuth(data.token, data.access_token, user, isIamSession)
      }
      // An iSupply session never shows its token, so there is nothing to save.
      toast.info(isIamSession ? 'Other devices signed out' : 'New token generated — save it now', { duration: 6000 })
    },
    onError: (error) => { toastApiError(error) },
  })
}
