import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createAdminUser, type CreateAdminUserPayload } from '@/features/admin/api'
import { adminUsersQueryKey } from './useAdminUsers'

export function useCreateAdminUser() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateAdminUserPayload) => createAdminUser(payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminUsersQueryKey }),
  })
}
