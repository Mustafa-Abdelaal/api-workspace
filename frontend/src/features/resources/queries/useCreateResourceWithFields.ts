import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createResource } from '@/features/resources/api'
import { createBatchFieldsForResource } from '@/features/fields/api'
import { updateEndpoint } from '@/features/endpoints/api'
import { resourcesQueryKey } from './useResourceList'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { CreateResourcePayload } from '@/types/resource'
import type { CreateFieldPayload } from '@/types/field'
import type { Resource } from '@/types/resource'

interface CreateResourceWithFieldsParams {
  endpointId: string
  resource: CreateResourcePayload
  fields: CreateFieldPayload[]
}

export function useCreateResourceWithFields(projectId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      endpointId,
      resource,
      fields,
    }: CreateResourceWithFieldsParams): Promise<Resource> => {
      const created = await createResource(projectId, resource)

      if (fields.length > 0) {
        await createBatchFieldsForResource(created.id, fields)
      }

      // Built from an actual response body, so it describes the whole body, not what is under `data` (ADR 030).
      await updateEndpoint(endpointId, { resource_id: created.id, response_wrapped: false })

      return created
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}
