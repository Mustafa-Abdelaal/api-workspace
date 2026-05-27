import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createFieldForDTO,
  createFieldForResource,
  updateField,
  deleteField,
} from '@/features/fields/api'
import type { CreateFieldPayload, UpdateFieldPayload } from '@/types/field'
import { fieldListForDTOQueryKey, fieldListForResourceQueryKey } from './useFieldList'

export function useCreateFieldForDTO(dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFieldPayload) => createFieldForDTO(dtoId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dtoId) })
    },
  })
}

export function useCreateFieldForResource(resourceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFieldPayload) => createFieldForResource(resourceId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: fieldListForResourceQueryKey(resourceId) })
    },
  })
}

export function useUpdateField(invalidateKey: readonly string[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateFieldPayload }) =>
      updateField(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invalidateKey })
    },
  })
}

export function useDeleteField(invalidateKey: readonly string[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteField(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invalidateKey })
    },
  })
}
