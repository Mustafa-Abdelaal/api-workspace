import { useQuery } from '@tanstack/react-query'
import { listResources } from '@/features/resources/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export function resourcesQueryKey(projectId: string) {
  return ['resources', projectId] as const
}

export function useResourceList(projectId: string) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: resourcesQueryKey(projectId),
    queryFn: () => listResources(projectId),
    enabled: hasHydrated && !!token && !!projectId,
    staleTime: 30_000,
  })
}
