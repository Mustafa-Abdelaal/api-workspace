import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { changePassword } from '@/features/auth/api'
import { toastApiError } from '@/lib/toastError'

export function useChangePassword() {
  return useMutation({
    mutationFn: changePassword,
    onSuccess: () => { toast.success('Password changed') },
    onError: (error) => { toastApiError(error) },
  })
}
