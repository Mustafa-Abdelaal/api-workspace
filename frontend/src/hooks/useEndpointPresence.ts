import { useMemo } from 'react'
import { useSourceEnvironments } from '@/features/projects/queries/useSourceEnvironments'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { endpointPresence, type EndpointPresence } from '@/lib/sourcePresence'
import type { Endpoint } from '@/types/endpoint'

/** Where an imported endpoint exists across the project's tagged environments, relative to the
 *  environment that governs the project (ADR 031 §7). Untagged for a hand-made endpoint, for which
 *  this hook never fetches. */
export function useEndpointPresence(endpoint: Pick<Endpoint, 'project_id' | 'source'>): EndpointPresence {
  const sourceKey = endpoint.source?.key ?? null
  const { data } = useSourceEnvironments(sourceKey ? endpoint.project_id : null)
  const { environmentId } = useGoverningEnvironment(sourceKey ? endpoint.project_id : null)

  return useMemo(() => endpointPresence(data, sourceKey, environmentId), [data, sourceKey, environmentId])
}
