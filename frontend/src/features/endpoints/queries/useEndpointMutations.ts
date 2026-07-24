import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createEndpoint, updateEndpoint, deleteEndpoint, duplicateEndpoint } from '@/features/endpoints/api'
import { endpointListQueryKey } from './useEndpointList'
import { useUIStore } from '@/lib/store'
import type { CreateEndpointPayload, UpdateEndpointPayload, Endpoint } from '@/types/endpoint'

export function useCreateEndpoint(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateEndpointPayload) => createEndpoint(projectId, payload),
    onSuccess: (created) => {
      // Seed the cache synchronously so a tab opened immediately after create (same tick)
      // doesn't get pruned by the "endpoint no longer exists" effect before the
      // invalidated refetch below resolves.
      queryClient.setQueryData<Endpoint[]>(endpointListQueryKey(projectId), (old) =>
        old ? [...old, created] : [created],
      )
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

export function useDuplicateEndpoint(projectId: string) {
  const queryClient = useQueryClient()
  const openTab = useUIStore((s) => s.openTab)
  return useMutation({
    mutationFn: (id: string) => duplicateEndpoint(id),
    onSuccess: (endpoint) => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
    },
  })
}
