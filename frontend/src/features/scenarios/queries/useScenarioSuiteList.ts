import { useQuery } from '@tanstack/react-query'
import { listScenarioSuites } from '@/features/scenarios/api'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'

export function scenarioSuitesQueryKey(projectId: string) {
  return ['scenario-suites', projectId] as const
}

export function useScenarioSuiteList(projectId: string) {
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()

  return useQuery({
    queryKey: scenarioSuitesQueryKey(projectId),
    queryFn: () => listScenarioSuites(projectId),
    enabled: hasHydrated && !!token && !!projectId,
    staleTime: 30_000,
  })
}
