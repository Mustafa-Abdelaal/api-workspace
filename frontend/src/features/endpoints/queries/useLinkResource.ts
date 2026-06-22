import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { updateEndpoint } from '@/features/endpoints/api'
import { toastApiError } from '@/lib/toastError'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'

export function useLinkResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ endpointId, resourceId }: { endpointId: string; resourceId: string | null }) =>
      updateEndpoint(endpointId, { resource_id: resourceId }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      toast.success(variables.resourceId === null ? 'Resource unlinked' : 'Resource linked')
    },
    onError: (error) => { toastApiError(error) },
  })
}
