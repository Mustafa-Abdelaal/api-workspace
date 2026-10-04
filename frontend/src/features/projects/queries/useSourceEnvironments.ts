import { useQuery } from '@tanstack/react-query'
import { getSourceEnvironments } from '@/features/projects/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'

/** Nested under the endpoint list's key, so every invalidation of a project's endpoints refetches
 *  presence too (ADR 031 §6). */
export const sourceEnvironmentsQueryKey = (projectId: string) =>
  [...endpointListQueryKey(projectId), 'source-environments'] as const

/** A project's stored Source Sync contracts and per-key presence. `null` disables it — sidebar rows pass
 *  `null` for a hand-made endpoint, so they never fetch it for a project with no imported endpoints (the
 *  Integrations tab does, whenever the project has an integration). Always
 *  stale like the endpoint list, so it refetches on mount and focus; rows mounting together share
 *  one deduped request. */
export function useSourceEnvironments(projectId: string | null) {
  return useQuery({
    queryKey: sourceEnvironmentsQueryKey(projectId ?? ''),
    queryFn: () => getSourceEnvironments(projectId as string),
    enabled: !!projectId,
    staleTime: 0,
  })
}
