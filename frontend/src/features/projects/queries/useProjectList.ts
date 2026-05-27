import { useQuery } from '@tanstack/react-query'
import { listProjects } from '@/features/projects/api'

export const projectsQueryKey = ['projects'] as const

export function useProjectList() {
  return useQuery({
    queryKey: projectsQueryKey,
    queryFn: listProjects,
    // Data is only invalidated by our own mutations, so 30 s of freshness
    // eliminates redundant background refetches on every workspace mount.
    staleTime: 30_000,
  })
}
