import { useQueries } from '@tanstack/react-query'
import { listEndpoints } from '@/features/endpoints/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'

/** One `useEndpointList`-per-project fan-out (Phase 6.2 P2-5), mirroring the exact
 * `useQueries` pattern `useDriftValidation.ts`'s `useResourceFieldsWave` already
 * established. Shares `endpointListQueryKey`/`listEndpoints` with the per-project
 * sidebar panels — an already-expanded project's endpoints cost no extra request
 * here, and a project fetched only for this cross-project search populates the same
 * cache a later sidebar expand of that project will read from. */
export function useAllProjectsEndpointList(projectIds: string[], enabled: boolean) {
  return useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: endpointListQueryKey(projectId),
      queryFn: () => listEndpoints(projectId),
      staleTime: 0,
      enabled,
    })),
  })
}
