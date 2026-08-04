import { useQuery } from '@tanstack/react-query'
import { listScenarioRuns } from '@/features/scenarios/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export function scenarioRunsQueryKey(suiteId: string) {
  return ['scenario-runs', suiteId] as const
}

export function useScenarioRunList(suiteId: string) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: scenarioRunsQueryKey(suiteId),
    queryFn: () => listScenarioRuns(suiteId),
    enabled: hasHydrated && !!token && !!suiteId,
    staleTime: 30_000,
  })
}
