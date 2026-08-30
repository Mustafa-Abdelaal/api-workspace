import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { toastApiError } from '@/lib/toastError'
import { ApiError } from '@/lib/api'
import { createEndpoint, updateEndpoint, deleteEndpoint, duplicateEndpoint, listEndpoints } from '@/features/endpoints/api'
import { stripStringFromEndpoint } from '@/features/endpoints/lib/stripEndpointString'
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

/** Thrown when the bulk remove-string loop fails partway through, so `onError` can
 *  report exactly how many endpoints were already updated before the failure —
 *  the loop isn't atomic (each endpoint is its own request), and the confirmation
 *  dialog's "This will remove every occurrence... this cannot be undone" copy
 *  otherwise reads as one all-or-nothing operation (2026-08-30 harden pass). */
class BulkEndpointUpdateError extends Error {
  affected: number
  cause: unknown

  constructor(affected: number, cause: unknown) {
    super('Bulk endpoint update failed partway through')
    this.affected = affected
    this.cause = cause
  }
}

export function useRemoveStringFromEndpoints(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (search: string) => {
      const trimmed = search.trim()
      if (!trimmed) return { affected: 0, skipped: true }

      const endpoints =
        queryClient.getQueryData<Endpoint[]>(endpointListQueryKey(projectId)) ??
        (await listEndpoints(projectId))

      let affected = 0
      for (const endpoint of endpoints) {
        const payload = stripStringFromEndpoint(endpoint, trimmed)
        if (payload) {
          try {
            await updateEndpoint(endpoint.id, payload)
            affected++
          } catch (err) {
            throw new BulkEndpointUpdateError(affected, err)
          }
        }
      }

      return { affected, skipped: false }
    },
    onSuccess: ({ affected, skipped }) => {
      if (skipped) return

      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      toast.success(
        affected === 0
          ? 'No endpoints contained that string'
          : affected === 1
            ? 'Updated 1 endpoint'
            : `Updated ${affected} endpoints`,
      )
    },
    onError: (error) => {
      // A partial failure mid-loop may have already persisted some updates — refresh
      // the cache to reflect whatever succeeded before the error.
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })

      if (error instanceof BulkEndpointUpdateError) {
        const cause = error.cause
        const detail = cause instanceof ApiError
          ? cause.payload.message
          : cause instanceof Error ? cause.message : String(cause)
        toast.error(
          error.affected === 0
            ? `Update failed before any endpoint was changed — ${detail}`
            : `Updated ${error.affected} endpoint${error.affected === 1 ? '' : 's'}, then failed — ${detail}`,
        )
        return
      }
      toastApiError(error)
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
