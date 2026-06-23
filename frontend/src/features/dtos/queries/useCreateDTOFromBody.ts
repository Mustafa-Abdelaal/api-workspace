import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createDTO } from '@/features/dtos/api'
import { createFieldForDTO } from '@/features/fields/api'
import { toastApiError } from '@/lib/toastError'
import { dtoQueryKey } from './useDTOQuery'
import { fieldListForDTOQueryKey } from '@/features/fields/queries/useFieldList'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { CreateFieldPayload } from '@/types/field'
import type { RequestDTO } from '@/types/dto'

interface CreateDTOFromBodyParams {
  description?: string | null
  fields: CreateFieldPayload[]
}

export function useCreateDTOFromBody(endpointId: string, projectId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ description, fields }: CreateDTOFromBodyParams): Promise<RequestDTO> => {
      const dto = await createDTO(endpointId, { description: description ?? null })
      for (const field of fields) {
        await createFieldForDTO(dto.id, field)
      }
      return dto
    },
    onSuccess: (dto) => {
      void queryClient.invalidateQueries({ queryKey: dtoQueryKey(endpointId) })
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dto.id) })
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      toast.success('Schema saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}
