import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { listFieldsForDTO, listFieldsForEndpoint, listFieldsForResource } from '@/features/fields/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { FIELD_STALE_TIME_MS } from '@/lib/constants'
import type { Field } from '@/types/field'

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

/** The fields of every Resource the given fields link to (an Object, or a List of objects),
 *  nested ones included, keyed by Resource id — so a nested Form row can find its own field.
 *  A level appears once the level above it has loaded; a Resource that links back to one
 *  already seen is fetched once. */
export function useNestedResourceFields(fields: Field[]): Map<string, Field[]> {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()
  const queryClient = useQueryClient()

  const ids: string[] = []
  const seen = new Set<string>()
  const pending = [...fields]
  while (pending.length > 0) {
    const field = pending.shift()!
    const id = field.resource_id
    if (!id || seen.has(id) || (field.type !== 'object' && field.type !== 'array')) continue
    seen.add(id)
    ids.push(id)
    pending.push(...(queryClient.getQueryData<Field[]>(fieldListForResourceQueryKey(id)) ?? []))
  }

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: fieldListForResourceQueryKey(id),
      queryFn: () => listFieldsForResource(id),
      enabled: hasHydrated && !!token,
      staleTime: FIELD_STALE_TIME_MS,
    })),
  })

  const byId = new Map<string, Field[]>()
  ids.forEach((id, i) => {
    const data = results[i]?.data
    if (data) byId.set(id, data)
  })
  return byId
}
