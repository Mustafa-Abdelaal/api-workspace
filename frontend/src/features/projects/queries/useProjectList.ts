import { useQuery } from '@tanstack/react-query'
import { listProjects } from '@/features/projects/api'
import { useAuthStore } from '@/lib/authStore'

export const projectsQueryKey = ['projects'] as const

export function useProjectList() {
  const token = useAuthStore((s) => s.token)

  return useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjects,
    // Only fire when authenticated — without this guard the query fires on cold
    // mount before Zustand rehydrates from localStorage, producing a spurious 401.
    enabled: !!token,
    // Data is only invalidated by our own mutations, so 30 s of freshness
    // eliminates redundant background refetches on every workspace mount.
    staleTime: 30_000,
  })
}
