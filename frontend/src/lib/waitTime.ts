import type { QueryClient } from '@tanstack/react-query'
import { listEndpoints } from '@/features/endpoints/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { Endpoint } from '@/types/endpoint'

/** "Wait up to N seconds" (a request's Settings tab): the most an endpoint and the Postboy server take. */
export const MAX_WAIT_SECONDS = 300

/** What a typed value becomes: whole seconds up to the most, or null (the default wait) for none.
 *  Reading stops at the first non-digit, so a pasted "1.5" is 1 second, never 15. */
export function parseWaitSeconds(text: string): number | null {
  const seconds = Number(/^\d*/.exec(text.trim())?.[0])
  return seconds > 0 ? Math.min(seconds, MAX_WAIT_SECONDS) : null
}

/** The wait a tab sends with: what its Settings tab holds (null once cleared), else the saved endpoint's. */
export function effectiveWaitSeconds(draft: number | null | undefined, saved: number | null | undefined): number | null {
  return draft !== undefined ? draft : saved ?? null
}

/** The saved wait of the endpoint a Workflow step was made from; null for a custom step or a list that won't load. */
export async function savedWaitSeconds(queryClient: QueryClient, projectId: string, endpointId: string | null | undefined): Promise<number | null> {
  if (!endpointId) return null
  try {
    const endpoints = await queryClient.ensureQueryData<Endpoint[]>({
      queryKey: endpointListQueryKey(projectId),
      queryFn: () => listEndpoints(projectId),
    })
    return endpoints.find((endpoint) => endpoint.id === endpointId)?.wait_seconds ?? null
  } catch {
    return null
  }
}
