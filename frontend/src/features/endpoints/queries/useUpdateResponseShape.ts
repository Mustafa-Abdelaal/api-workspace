import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { updateEndpoint } from '@/features/endpoints/api'
import { toastApiError } from '@/lib/toastError'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { ResponseShape } from '@/types/endpoint'

/** Changes how an endpoint returns its Resource (ADR 030 §1). */
export function useUpdateResponseShape(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      endpointId,
      ...payload
    }: {
      endpointId: string
      response_shape?: ResponseShape
      response_wrapped?: boolean
    }) => updateEndpoint(endpointId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      toast.success('Response shape updated')
    },
    onError: (error) => { toastApiError(error) },
  })
}
