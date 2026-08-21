import { useQueries } from '@tanstack/react-query'
import { listEnvironments } from '@/features/variables/api'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'

/** One `useEnvironmentList`-per-project fan-out, mirroring `useAllProjectsEndpointList`'s
 * pattern for the global search result list — an already-expanded project's environments
 * cost no extra request here, and a project fetched only for this cross-project search
 * populates the same cache the top bar's environment dropdown reads from. */
export function useAllProjectsEnvironmentList(projectIds: string[], enabled: boolean) {
  return useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: environmentListQueryKey(projectId),
      queryFn: () => listEnvironments(projectId),
      staleTime: 0,
      enabled,
    })),
  })
}
