import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createFieldForDTO,
  createFieldForResource,
  createBatchFieldsForDTO,
  createBatchFieldsForResource,
  updateField,
  deleteField,
} from '@/features/fields/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateFieldPayload, UpdateFieldPayload } from '@/types/field'
import { fieldListForDTOQueryKey, fieldListForResourceQueryKey } from './useFieldList'

export function useCreateFieldForDTO(dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFieldPayload) => createFieldForDTO(dtoId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dtoId) })
      toast.success('Field added')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useCreateFieldForResource(resourceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFieldPayload) => createFieldForResource(resourceId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: fieldListForResourceQueryKey(resourceId) })
      toast.success('Field added')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useCreateBatchFieldsForDTO(dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (fields: CreateFieldPayload[]) => createBatchFieldsForDTO(dtoId, fields),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dtoId) })
      toast.success(created.length === 1 ? 'Field added' : `${created.length} fields added`)
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useCreateBatchFieldsForResource(resourceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (fields: CreateFieldPayload[]) => createBatchFieldsForResource(resourceId, fields),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForResourceQueryKey(resourceId) })
      toast.success(created.length === 1 ? 'Field added' : `${created.length} fields added`)
    },
    onError: (error) => { toastApiError(error) },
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
      // No generic success toast here — FieldTable's onDelete wiring shows a richer
      // "Deleted field X" toast with Undo once this resolves (2026-08-20 UX audit P1-5
      // remainder), gated on this same onSuccess via the mutate()-level callback it passes.
    },
    onError: (error) => { toastApiError(error) },
  })
}
