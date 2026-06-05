import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { listAdminUsers } from '@/features/admin/api'

export const adminUsersQueryKey = ['admin', 'users'] as const

export function useAdminUsers() {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: adminUsersQueryKey,
    queryFn: listAdminUsers,
    enabled: hasHydrated && !!token,
    select: (data) => data.data,
  })
}
