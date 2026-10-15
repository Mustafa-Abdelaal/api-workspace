import { useQueries } from '@tanstack/react-query'
import { listEnvironmentVariables } from '@/features/variables/api'
import { environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import type { EnvironmentVariable } from '@/types/variable'

/** One environment-variable list per environment, for Search everywhere (SEARCH-01) — the
 * same cache entries the Variables panel reads, so an environment already opened there costs
 * no request, and every variable mutation's invalidation keeps these fresh. Unlike the
 * project-level fan-outs it keeps the default stale time: a palette reopened within a few
 * minutes doesn't refetch one list per environment of every project again. `baseUrl` is
 * hidden the same way `useEnvironmentVariableList` hides it: it is the project's Base URL. */
export function useAllEnvironmentVariableLists(environmentIds: string[], enabled: boolean) {
  return useQueries({
    queries: environmentIds.map((environmentId) => ({
      queryKey: environmentVariableQueryKey(environmentId),
      queryFn: () => listEnvironmentVariables(environmentId),
      enabled,
      select: (rows: EnvironmentVariable[]) => rows.filter((v) => !isReservedBaseUrlKey(v.key)),
    })),
  })
}
