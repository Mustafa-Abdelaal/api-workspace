import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import {
  listRequestHistory,
  createRequestHistoryEntry,
  clearRequestHistory,
  type CreateRequestHistoryEntryPayload,
} from '@/features/history/api'

export function requestHistoryQueryKey(endpointId: string) {
  return ['request-history', endpointId] as const
}

/** Fetches the persisted, per-endpoint request history (newest first, capped server-side). */
export function useRequestHistoryList(endpointId: string | null | undefined) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: requestHistoryQueryKey(endpointId ?? ''),
    queryFn: () => listRequestHistory(endpointId!),
    enabled: hasHydrated && !!token && !!endpointId,
    staleTime: 0,
  })
}

export function useCreateRequestHistoryEntry(endpointId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateRequestHistoryEntryPayload) => {
      if (!endpointId) return Promise.resolve(undefined)
      return createRequestHistoryEntry(endpointId, payload)
    },
    onSuccess: () => {
      if (endpointId) {
        void queryClient.invalidateQueries({ queryKey: requestHistoryQueryKey(endpointId) })
      }
    },
  })
}

export function useClearRequestHistory(endpointId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => clearRequestHistory(endpointId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: requestHistoryQueryKey(endpointId) })
    },
  })
}
