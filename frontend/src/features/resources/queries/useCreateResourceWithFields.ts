import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createResource } from '@/features/resources/api'
import { createBatchFieldsForEndpoint, createBatchFieldsForResource, listFieldsForEndpoint } from '@/features/fields/api'
import { fieldListForEndpointQueryKey } from '@/features/fields/queries/useFieldList'
import { updateEndpoint } from '@/features/endpoints/api'
import { resourcesQueryKey } from './useResourceList'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { CreateResourcePayload } from '@/types/resource'
import type { CreateFieldPayload } from '@/types/field'
import type { Resource } from '@/types/resource'
import type { ResponseShape } from '@/types/endpoint'
interface CreateResourceWithFieldsParams {
  endpointId: string
  resource: CreateResourcePayload
  fields: CreateFieldPayload[]
  response_shape?: ResponseShape
  response_wrapped?: boolean
  /** Root keys beside `data` in a paginator body — saved on the endpoint (ADR 030 §2), never on the Resource. */
  extraFields?: CreateFieldPayload[]
}

export function useCreateResourceWithFields(projectId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      endpointId,
      resource,
      fields,
      response_shape,
      response_wrapped,
      extraFields,
    }: CreateResourceWithFieldsParams): Promise<Resource> => {
      const created = await createResource(projectId, resource)

      if (fields.length > 0) {
        await createBatchFieldsForResource(created.id, fields)
      }

      // Built from an actual response body, so it describes the whole body, not what is under `data` (ADR 030).
      // A wrapped list passes response_wrapped: true and response_shape: 'list' (the items live under `data`).
      await updateEndpoint(endpointId, {
        resource_id: created.id,
        response_wrapped: response_wrapped ?? false,
        ...(response_shape ? { response_shape } : {}),
      })

      // A hand-made endpoint field wins, and a re-save after Undo must not fail on a
      // duplicate name. Extras go to the endpoint, never into the Resource's own batch.
      if (extraFields && extraFields.length > 0) {
        const existing = await listFieldsForEndpoint(endpointId)
        const existingNames = new Set(existing.map((f) => f.name))
        const toCreate = extraFields.filter((f) => !existingNames.has(f.name))
        if (toCreate.length > 0) {
          await createBatchFieldsForEndpoint(endpointId, toCreate)
        }
      }

      return created
    },
    onSuccess: (_created, variables) => {
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: fieldListForEndpointQueryKey(variables.endpointId) })
    },
  })
}
