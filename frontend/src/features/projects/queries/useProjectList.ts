import { useQuery } from '@tanstack/react-query'
import { listProjects } from '@/features/projects/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export const projectsQueryKey = ['projects'] as const

export function useProjectList() {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjects,
    enabled: hasHydrated && !!token,
    staleTime: 30_000,
  })
}
