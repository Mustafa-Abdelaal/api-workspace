import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { listAdminProjects } from '@/features/admin/api'

export const adminProjectsQueryKey = ['admin', 'projects'] as const

export function useAdminProjects() {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: adminProjectsQueryKey,
    queryFn: listAdminProjects,
    enabled: hasHydrated && !!token,
    select: (data) => data.data,
  })
}
