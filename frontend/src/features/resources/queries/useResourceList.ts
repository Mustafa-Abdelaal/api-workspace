import { useQuery } from '@tanstack/react-query'
import { listResources, getResourceUsages } from '@/features/resources/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export function resourcesQueryKey(projectId: string) {
  return ['resources', projectId] as const
}

export function useResourceList(projectId: string) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: resourcesQueryKey(projectId),
    queryFn: () => listResources(projectId),
    enabled: hasHydrated && !!token && !!projectId,
    staleTime: 30_000,
  })
}

export function resourceUsagesQueryKey(resourceId: string) {
  return ['resource-usages', resourceId] as const
}

/** Fetched only while a delete confirmation is actually showing (`enabled`) — the
 *  user sees what a resource is used by up front, before confirming, instead of
 *  only after a blocked delete attempt's generic error sentence. */
export function useResourceUsages(resourceId: string, enabled: boolean) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: resourceUsagesQueryKey(resourceId),
    queryFn: () => getResourceUsages(resourceId),
    enabled: enabled && hasHydrated && !!token && !!resourceId,
  })
}
