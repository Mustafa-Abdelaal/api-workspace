import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { updateEndpoint } from '@/features/endpoints/api'
import { createBatchFieldsForEndpoint, listFieldsForEndpoint } from '@/features/fields/api'
import { fieldListForEndpointQueryKey } from '@/features/fields/queries/useFieldList'
import { toastApiError } from '@/lib/toastError'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { ResponseShape } from '@/types/endpoint'
import type { CreateFieldPayload } from '@/types/field'

export function useLinkResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      endpointId,
      resourceId,
      response_shape,
      response_wrapped,
      extraFields,
    }: {
      endpointId: string
      resourceId: string | null
      response_shape?: ResponseShape
      response_wrapped?: boolean
      /** Root keys beside `data` in a paginator body — saved on the endpoint (ADR 030 §2). */
      extraFields?: CreateFieldPayload[]
    }) => {
      await updateEndpoint(endpointId, {
        resource_id: resourceId,
        // A list response links its shape in the same PATCH; omit each key when undefined so a
        // hand-set shape is never overwritten (and response_wrapped: false is never sent by default).
        ...(response_shape ? { response_shape } : {}),
        ...(response_wrapped !== undefined ? { response_wrapped } : {}),
      })

      // An existing endpoint field wins, so linking again never fails on a duplicate name.
      if (resourceId !== null && extraFields && extraFields.length > 0) {
        const existing = await listFieldsForEndpoint(endpointId)
        const existingNames = new Set(existing.map((f) => f.name))
        const toCreate = extraFields.filter((f) => !existingNames.has(f.name))
        if (toCreate.length > 0) {
          await createBatchFieldsForEndpoint(endpointId, toCreate)
        }
      }
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.resourceId === null ? 'Resource unlinked' : 'Resource linked')
    },
    onError: (error) => { toastApiError(error) },
    // Also after an error: the link may be saved when only the extra fields failed.
    onSettled: (_data, _error, variables) => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      if (variables.extraFields) {
        void queryClient.invalidateQueries({ queryKey: fieldListForEndpointQueryKey(variables.endpointId) })
      }
    },
  })
}
