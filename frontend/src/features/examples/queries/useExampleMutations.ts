import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createExample, updateExample, deleteExample } from '@/features/examples/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateExamplePayload, UpdateExamplePayload } from '@/types/example'

export function exampleListQueryKey(endpointId: string) {
  return ['examples', endpointId] as const
}

export function useCreateExample(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateExamplePayload) => createExample(endpointId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: exampleListQueryKey(endpointId) })
      toast.success('Example saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateExample(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateExamplePayload }) =>
      updateExample(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: exampleListQueryKey(endpointId) })
    },
  })
}

export function useDeleteExample(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteExample(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: exampleListQueryKey(endpointId) })
    },
  })
}
