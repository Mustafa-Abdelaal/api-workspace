import { useQueries } from '@tanstack/react-query'
import { listResources } from '@/features/resources/api'
import { resourcesQueryKey } from '@/features/resources/queries/useResourceList'

/** One `useResourceList`-per-project fan-out, mirroring `useAllProjectsEndpointList`'s
 * pattern for the global search result list — an already-expanded project's resources
 * cost no extra request here, and a project fetched only for this cross-project search
 * populates the same cache a later sidebar expand of that project will read from. */
export function useAllProjectsResourceList(projectIds: string[], enabled: boolean) {
  return useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: resourcesQueryKey(projectId),
      queryFn: () => listResources(projectId),
      staleTime: 30_000,
      enabled,
    })),
  })
}
