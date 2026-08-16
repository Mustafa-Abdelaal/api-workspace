import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createResource, updateResource, deleteResource } from '@/features/resources/api'
import { ApiError } from '@/lib/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateResourcePayload, UpdateResourcePayload } from '@/types/resource'
import { resourcesQueryKey } from './useResourceList'

export function useCreateResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateResourcePayload) => createResource(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
      toast.success('Resource created')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateResourcePayload }) =>
      updateResource(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
    },
  })
}

export function useDeleteResource(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteResource(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
    },
    onError: (error) => {
      // Delete has no form to render a 422 inline against — surface it as a toast
      // instead of falling through toastApiError's generic "422s render inline" skip.
      if (error instanceof ApiError && error.status === 422) {
        toast.error(error.payload.errors?.resource?.[0] ?? error.payload.message)
        return
      }
      toastApiError(error)
    },
  })
}
