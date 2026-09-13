import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { listAdminProjectMembers } from '@/features/admin/api'

export const adminProjectMembersQueryKey = (projectId: string) =>
  ['admin', 'projects', projectId, 'members'] as const

export function useAdminProjectMembers(projectId: string | null) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: adminProjectMembersQueryKey(projectId ?? ''),
    queryFn: () => listAdminProjectMembers(projectId as string),
    enabled: hasHydrated && !!token && !!projectId,
    select: (data) => data.data,
  })
}
