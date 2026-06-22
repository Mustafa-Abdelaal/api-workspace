import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createDTO, updateDTO, deleteDTO } from '@/features/dtos/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateDTOPayload, UpdateDTOPayload } from '@/types/dto'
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
