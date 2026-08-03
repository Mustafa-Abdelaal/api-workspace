import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createResource } from '@/features/resources/api'
import { createBatchFieldsForResource } from '@/features/fields/api'
import { resourcesQueryKey } from './useResourceList'
import type { CreateResourcePayload } from '@/types/resource'
import type { CreateFieldPayload } from '@/types/field'
import type { Resource } from '@/types/resource'

interface CreateResourceWithOwnFieldsParams {
  resource: CreateResourcePayload
  fields: CreateFieldPayload[]
}

/**
 * Like `useCreateResourceWithFields`, but does not wire the created resource into
 * an endpoint's `resource_id` — used by the Extract Resource tree walker for
 * nested/child resources (e.g. `RoleResource`), where only the root resource of
 * the extraction session should become the endpoint's response resource.
 */
export function useCreateResourceWithOwnFields(projectId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      resource,
      fields,
    }: CreateResourceWithOwnFieldsParams): Promise<Resource> => {
      const created = await createResource(projectId, resource)

      if (fields.length > 0) {
        await createBatchFieldsForResource(created.id, fields)
      }

      return created
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
    },
  })
}
