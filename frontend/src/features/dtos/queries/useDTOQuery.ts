import { useQuery } from '@tanstack/react-query'
import { getDTOForEndpoint } from '@/features/dtos/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export function dtoQueryKey(endpointId: string) {
  return ['dto', endpointId] as const
}

/**
 * Fetches the DTO for the given endpoint.
 * Returns `{ data: null }` (not an error) when no DTO has been created yet.
 * Guards on auth token per CLAUDE.md: enabled only when authenticated.
 */
export function useDTOQuery(endpointId: string) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: dtoQueryKey(endpointId),
    queryFn: () => getDTOForEndpoint(endpointId),
    enabled: hasHydrated && !!token && !!endpointId,
    staleTime: 30_000,
  })
}
