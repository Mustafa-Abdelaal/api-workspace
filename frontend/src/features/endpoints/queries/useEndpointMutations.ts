import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createEndpoint, updateEndpoint, deleteEndpoint } from '@/features/endpoints/api'
import { endpointListQueryKey } from './useEndpointList'
import type { CreateEndpointPayload, UpdateEndpointPayload } from '@/types/endpoint'

export function useCreateEndpoint(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateEndpointPayload) => createEndpoint(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}

export function useUpdateEndpoint(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateEndpointPayload }) =>
      updateEndpoint(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}

export function useDeleteEndpoint(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteEndpoint(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}
