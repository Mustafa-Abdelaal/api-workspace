import { useQuery } from '@tanstack/react-query'
import { listEndpoints } from '@/features/endpoints/api'

export function endpointListQueryKey(projectId: string) {
  return ['projects', projectId, 'endpoints'] as const
}

export function useEndpointList(projectId: string) {
  return useQuery({
    queryKey: endpointListQueryKey(projectId),
    queryFn: () => listEndpoints(projectId),
    staleTime: 30_000,
    enabled: !!projectId,
  })
}
