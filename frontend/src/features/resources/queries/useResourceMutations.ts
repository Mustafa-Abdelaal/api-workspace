import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createResource, updateResource, deleteResource } from '@/features/resources/api'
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
  })
}
