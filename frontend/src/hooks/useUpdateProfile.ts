import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateProfile } from '@/features/auth/api'
import { useAuthStore } from '@/lib/authStore'

export function useUpdateProfile() {
  const setUser = useAuthStore((s) => s.setUser)
  const qc = useQueryClient()

  return useMutation({
    mutationFn: updateProfile,
    onSuccess: (data) => {
      setUser(data.user)
      void qc.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
  })
}
