import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deleteAdminUser } from '@/features/admin/api'
import { adminUsersQueryKey } from './useAdminUsers'

export function useDeleteAdminUser() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (userId: string) => deleteAdminUser(userId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminUsersQueryKey }),
  })
}
