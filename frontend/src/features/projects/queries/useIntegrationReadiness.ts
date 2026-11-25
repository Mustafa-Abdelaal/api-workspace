import { useQuery } from '@tanstack/react-query'
import { getIntegrationReadiness } from '@/features/projects/api'

/** Keyed by the integration's last push time too, so a new push (seen when the integration list
 *  refetches) reads the new contract's gaps instead of a cached report. */
export const integrationReadinessQueryKey = (projectId: string, integrationId: string, lastSyncedAt: string | null) =>
  ['integration-readiness', projectId, integrationId, lastSyncedAt] as const

/** What the integration's latest shared push is missing, counted by the server from the stored contract. */
export function useIntegrationReadiness(projectId: string, integrationId: string, lastSyncedAt: string | null) {
  return useQuery({
    queryKey: integrationReadinessQueryKey(projectId, integrationId, lastSyncedAt),
    queryFn: () => getIntegrationReadiness(integrationId),
    enabled: lastSyncedAt !== null,
  })
}
