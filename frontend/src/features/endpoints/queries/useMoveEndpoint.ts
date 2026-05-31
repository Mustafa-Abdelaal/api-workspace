import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateEndpoint } from '@/features/endpoints/api'
import { endpointListQueryKey } from './useEndpointList'
import type { Endpoint } from '@/types/endpoint'

interface MoveEndpointPayload {
  id: string
  projectId: string
  folder_id: string | null
  order: number
}

export function useMoveEndpoint() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, folder_id, order }: MoveEndpointPayload) =>
      updateEndpoint(id, { folder_id, order }),
    onMutate: async ({ id, projectId, folder_id, order }) => {
      const queryKey = endpointListQueryKey(projectId)
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<Endpoint[]>(queryKey)
      queryClient.setQueryData<Endpoint[]>(queryKey, (old) => {
        if (!old) return old
        return old.map((e) => (e.id === id ? { ...e, folder_id, order } : e))
      })
      return { previous, queryKey }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(context.queryKey, context.previous)
      }
    },
    onSettled: (_data, _err, { projectId }) => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}
