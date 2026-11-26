import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { updateEndpoint } from '@/features/endpoints/api'
import { toastApiError } from '@/lib/toastError'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { ResponseShape } from '@/types/endpoint'

export function useLinkResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      endpointId,
      resourceId,
      response_shape,
      response_wrapped,
    }: {
      endpointId: string
      resourceId: string | null
      response_shape?: ResponseShape
      response_wrapped?: boolean
    }) =>
      updateEndpoint(endpointId, {
        resource_id: resourceId,
        // A list response links its shape in the same PATCH; omit each key when undefined so a
        // hand-set shape is never overwritten (and response_wrapped: false is never sent by default).
        ...(response_shape ? { response_shape } : {}),
        ...(response_wrapped !== undefined ? { response_wrapped } : {}),
      }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      toast.success(variables.resourceId === null ? 'Resource unlinked' : 'Resource linked')
    },
    onError: (error) => { toastApiError(error) },
  })
}
