import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createDTO, updateDTO, deleteDTO } from '@/features/dtos/api'
import { createFieldForDTO } from '@/features/fields/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateDTOPayload, UpdateDTOPayload } from '@/types/dto'
import type { CreateFieldPayload } from '@/types/field'
import { dtoQueryKey } from './useDTOQuery'
import { fieldListForDTOQueryKey } from '@/features/fields/queries/useFieldList'

export function useCreateDTO(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateDTOPayload) => createDTO(endpointId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dtoQueryKey(endpointId) })
      toast.success('Schema saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

interface CreateDTOWithFieldsParams {
  description: string | null
  fields: CreateFieldPayload[]
}

/** Creates a DTO and its inferred fields in one action — the "Generate from body" path. */
export function useCreateDTOWithFields(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ description, fields }: CreateDTOWithFieldsParams) => {
      const dto = await createDTO(endpointId, { description })
      if (fields.length > 0) {
        await Promise.all(fields.map((field) => createFieldForDTO(dto.id, field)))
      }
      return dto
    },
    onSuccess: (dto) => {
      void queryClient.invalidateQueries({ queryKey: dtoQueryKey(endpointId) })
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dto.id) })
      toast.success('Schema generated')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateDTO(endpointId: string, dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateDTOPayload) => updateDTO(dtoId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dtoQueryKey(endpointId) })
      toast.success('Schema saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useDeleteDTO(endpointId: string, dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => deleteDTO(dtoId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dtoQueryKey(endpointId) })
      // Also evict the now-orphaned field list from the cache
      queryClient.removeQueries({ queryKey: fieldListForDTOQueryKey(dtoId) })
    },
  })
}
