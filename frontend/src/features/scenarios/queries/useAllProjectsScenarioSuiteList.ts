import { useQueries } from '@tanstack/react-query'
import { listScenarioSuites } from '@/features/scenarios/api'
import { scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'

/** One `useScenarioSuiteList`-per-project fan-out, mirroring `useAllProjectsEndpointList`'s
 * pattern for the global search result list — an already-expanded project's workflows
 * cost no extra request here, and a project fetched only for this cross-project search
 * populates the same cache a later sidebar expand of that project will read from. */
export function useAllProjectsScenarioSuiteList(projectIds: string[], enabled: boolean) {
  return useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: scenarioSuitesQueryKey(projectId),
      queryFn: () => listScenarioSuites(projectId),
      staleTime: 30_000,
      enabled,
    })),
  })
}
