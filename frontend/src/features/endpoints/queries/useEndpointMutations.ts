import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { toastApiError } from '@/lib/toastError'
import { ApiError } from '@/lib/api'
import { createEndpoint, updateEndpoint, deleteEndpoint, duplicateEndpoint, listEndpoints, bulkUpdateEndpointAuth } from '@/features/endpoints/api'
import { stripStringFromEndpoint } from '@/features/endpoints/lib/stripEndpointString'
import { endpointListQueryKey } from './useEndpointList'
import { useUIStore } from '@/lib/store'
import { useTreatSourcedAsManaged } from '@/features/projects/queries/useProjectIntegrations'
import type { CreateEndpointPayload, UpdateEndpointPayload, Endpoint, EndpointAuthType } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'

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
    onSuccess: (updated) => {
      // Patch the cached list synchronously with the mutation's own response, the
      // same pattern useCreateEndpoint already uses above — without this, callers
      // reading `endpoint` via useEndpointList (RequestPanel's dirty-diff included)
      // see stale pre-save values until the async invalidate below resolves, which
      // used to be able to re-trip the unsaved-changes dot right after a real save.
      queryClient.setQueryData<Endpoint[]>(endpointListQueryKey(projectId), (old) =>
        old ? old.map((e) => (e.id === updated.id ? updated : e)) : old,
      )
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
  // A source-managed endpoint (ADR 038 §1) is skipped: sync owns its path and query keys, and a
  // bulk tool has no "try in Send" mode (F24-RUN). Until the integrations list has loaded, every
  // imported endpoint counts as managed.
  const treatSourcedAsManaged = useTreatSourcedAsManaged(projectId)
  return useMutation({
    mutationFn: async (search: string) => {
      const trimmed = search.trim()
      if (!trimmed) return { affected: 0, managedSkipped: 0, skipped: true }

      const endpoints =
        queryClient.getQueryData<Endpoint[]>(endpointListQueryKey(projectId)) ??
        (await listEndpoints(projectId))

      let affected = 0
      let managedSkipped = 0
      for (const endpoint of endpoints) {
        const payload = stripStringFromEndpoint(endpoint, trimmed)
        if (payload && treatSourcedAsManaged && endpoint.source) {
          managedSkipped++
        } else if (payload) {
          try {
            await updateEndpoint(endpoint.id, payload)
            affected++
          } catch (err) {
            throw new BulkEndpointUpdateError(affected, err)
          }
        }
      }

      return { affected, managedSkipped, skipped: false }
    },
    onSuccess: ({ affected, managedSkipped, skipped }) => {
      if (skipped) return

      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      const updated = affected === 0
        ? managedSkipped > 0 ? 'No endpoints updated' : 'No endpoints contained that string'
        : affected === 1
          ? 'Updated 1 endpoint'
          : `Updated ${affected} endpoints`
      toast.success(managedSkipped > 0 ? `${updated}, skipped ${managedSkipped} managed by sync` : updated)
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

export function useBulkUpdateEndpointAuth(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { endpointIds: string[]; authType: EndpointAuthType; authConfig?: AuthConfig | null }) =>
      bulkUpdateEndpointAuth(projectId, {
        endpoint_ids: payload.endpointIds,
        auth_type: payload.authType,
        auth_config: payload.authConfig ?? null,
      }),
    onSuccess: (updated) => {
      const byId = new Map(updated.map((e) => [e.id, e]))
      queryClient.setQueryData<Endpoint[]>(endpointListQueryKey(projectId), (old) =>
        old ? old.map((e) => byId.get(e.id) ?? e) : old,
      )
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      toast.success(
        updated.length === 1 ? 'Updated auth on 1 endpoint' : `Updated auth on ${updated.length} endpoints`,
      )
    },
    onError: (error) => toastApiError(error),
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
