import { useQuery } from '@tanstack/react-query'
import { listFieldsForDTO, listFieldsForEndpoint, listFieldsForResource } from '@/features/fields/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { FIELD_STALE_TIME_MS } from '@/lib/constants'

export function fieldListForDTOQueryKey(dtoId: string) {
  return ['fields', 'dto', dtoId] as const
}

export function fieldListForResourceQueryKey(resourceId: string) {
  return ['fields', 'resource', resourceId] as const
}

/** The keys an endpoint returns beside its Resource (ADR 030 §2). */
export function fieldListForEndpointQueryKey(endpointId: string) {
  return ['fields', 'endpoint', endpointId] as const
}

export function useFieldListForDTO(dtoId: string | null | undefined) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: fieldListForDTOQueryKey(dtoId ?? ''),
    queryFn: () => listFieldsForDTO(dtoId!), // guarded by enabled below
    enabled: hasHydrated && !!token && !!dtoId,
    staleTime: FIELD_STALE_TIME_MS,
  })
}

export function useFieldListForResource(resourceId: string | null | undefined) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: fieldListForResourceQueryKey(resourceId ?? ''),
    queryFn: () => listFieldsForResource(resourceId!), // guarded by enabled below
    enabled: hasHydrated && !!token && !!resourceId,
    staleTime: FIELD_STALE_TIME_MS,
  })
}

export function useFieldListForEndpoint(endpointId: string | null | undefined) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: fieldListForEndpointQueryKey(endpointId ?? ''),
    queryFn: () => listFieldsForEndpoint(endpointId!), // guarded by enabled below
    enabled: hasHydrated && !!token && !!endpointId,
    staleTime: FIELD_STALE_TIME_MS,
  })
}
