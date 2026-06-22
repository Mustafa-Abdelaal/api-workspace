import { useQuery } from '@tanstack/react-query'
import { listProjectDTOs } from '@/features/dtos/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export function projectDTOsQueryKey(projectId: string) {
  return ['dtos', 'project', projectId] as const
}

export function useDTOList(projectId: string) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: projectDTOsQueryKey(projectId),
    queryFn: () => listProjectDTOs(projectId),
    enabled: hasHydrated && !!token && !!projectId,
    staleTime: 30_000,
  })
}
