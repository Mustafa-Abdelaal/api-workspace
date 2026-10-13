import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createFieldForDTO,
  createFieldForResource,
  createBatchFieldsForDTO,
  createBatchFieldsForEndpoint,
  createBatchFieldsForResource,
  updateField,
  deleteField,
} from '@/features/fields/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateFieldPayload, UpdateFieldPayload } from '@/types/field'
import { fieldListForDTOQueryKey, fieldListForEndpointQueryKey, fieldListForResourceQueryKey } from './useFieldList'

/** A field typed as a Resource is one of that Resource's usages (`nested_in_fields`), which the
 *  Contract view's "Used by N endpoints" count reads — so a field that gains, changes or may lose a
 *  Resource type refreshes every Resource's usages. */
function invalidateResourceUsages(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['resource-usages'] })
}

const nestsResource = (payloads: { resource_id?: string | null }[]) => payloads.some((p) => !!p.resource_id)

export function useCreateFieldForDTO(dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFieldPayload) => createFieldForDTO(dtoId, payload),
    onSuccess: (_created, payload) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dtoId) })
      if (nestsResource([payload])) invalidateResourceUsages(queryClient)
      toast.success('Field added')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useCreateFieldForResource(resourceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFieldPayload) => createFieldForResource(resourceId, payload),
    onSuccess: (_created, payload) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForResourceQueryKey(resourceId) })
      if (nestsResource([payload])) invalidateResourceUsages(queryClient)
      toast.success('Field added')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useCreateBatchFieldsForDTO(dtoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (fields: CreateFieldPayload[]) => createBatchFieldsForDTO(dtoId, fields),
    onSuccess: (created, fields) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForDTOQueryKey(dtoId) })
      if (nestsResource(fields)) invalidateResourceUsages(queryClient)
      toast.success(created.length === 1 ? 'Field added' : `${created.length} fields added`)
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useCreateBatchFieldsForResource(resourceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (fields: CreateFieldPayload[]) => createBatchFieldsForResource(resourceId, fields),
    onSuccess: (created, fields) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForResourceQueryKey(resourceId) })
      if (nestsResource(fields)) invalidateResourceUsages(queryClient)
      toast.success(created.length === 1 ? 'Field added' : `${created.length} fields added`)
    },
    onError: (error) => { toastApiError(error) },
  })
}

/** The keys an endpoint returns beside its Resource (ADR 030 §2). */
export function useCreateBatchFieldsForEndpoint(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (fields: CreateFieldPayload[]) => createBatchFieldsForEndpoint(endpointId, fields),
    onSuccess: (created, fields) => {
      void queryClient.invalidateQueries({ queryKey: fieldListForEndpointQueryKey(endpointId) })
      if (nestsResource(fields)) invalidateResourceUsages(queryClient)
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
    onSuccess: (_updated, { payload }) => {
      void queryClient.invalidateQueries({ queryKey: invalidateKey })
      if ('resource_id' in payload) invalidateResourceUsages(queryClient)
    },
  })
}

export function useDeleteField(invalidateKey: readonly string[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteField(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: invalidateKey })
      // The deleted field may have been typed as a Resource; nothing here says whether it was.
      invalidateResourceUsages(queryClient)
      // No generic success toast here — FieldTable's onDelete wiring shows a richer
      // "Deleted field X" toast with Undo once this resolves (2026-08-20 UX audit P1-5
      // remainder), gated on this same onSuccess via the mutate()-level callback it passes.
    },
    onError: (error) => { toastApiError(error) },
  })
}
