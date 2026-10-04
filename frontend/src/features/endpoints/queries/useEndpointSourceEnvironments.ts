import { useQuery } from '@tanstack/react-query'
import { getEndpointSourceEnvironments } from '@/features/endpoints/api'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'

/** Nested under the project's presence key (itself under the endpoint list's), so whatever refetches
 *  a project's endpoints or presence refetches this too. */
export const endpointSourceEnvironmentsQueryKey = (projectId: string, endpointId: string) =>
  [...sourceEnvironmentsQueryKey(projectId), endpointId] as const

/** One endpoint as each stored contract holds it, for the Contract view's field-level comparison
 *  (ADR 031 §7). `enabled: false` for an endpoint fewer than two tagged environments have. */
export function useEndpointSourceEnvironments(endpoint: { id: string; project_id: string }, enabled: boolean) {
  return useQuery({
    queryKey: endpointSourceEnvironmentsQueryKey(endpoint.project_id, endpoint.id),
    queryFn: () => getEndpointSourceEnvironments(endpoint.id),
    enabled,
    staleTime: 0,
  })
}
