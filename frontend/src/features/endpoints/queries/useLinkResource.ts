import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateEndpoint } from '@/features/endpoints/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'

export function useLinkResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ endpointId, resourceId }: { endpointId: string; resourceId: string | null }) =>
      updateEndpoint(endpointId, { resource_id: resourceId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}
