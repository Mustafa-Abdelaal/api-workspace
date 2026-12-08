import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { environmentVariableQueryKey, useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { useGlobalVariableList, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { listEnvironmentVariables } from '@/features/variables/api'
import { buildSecretKeyTest, type SecretFlagRow, type SecretKeyTest } from '@/lib/secretVariables'
import type { EnvironmentVariable } from '@/types/variable'

/** Keeps the combined result referentially stable while no list changed. */
const lists = (results: Array<{ data: EnvironmentVariable[] | undefined }>) => results.map((r) => r.data)

/**
 * The Secret switch for a project's variable context (VAR-SECRET-FLAG): one test every masking
 * path asks instead of guessing from the name. Built from every shared environment's variables
 * (plus the selected one when it is your private `local` environment), the project's variables,
 * your global variables, your overrides, your session values (as never-switched rows) and any
 * `extraRows` the caller already holds. The rule
 * is `buildSecretKeyTest`'s: a copy that was never switched keeps its name-based mask even when
 * another copy was switched off. While the lists load it is the old name guess, so nothing is
 * shown that was hidden.
 */
export function useSecretKeyTest(projectId: string | null, extraRows?: ReadonlyArray<SecretFlagRow>, targetEnvironmentId?: string | null): SecretKeyTest {
  const { environmentId } = useGoverningEnvironment(projectId, targetEnvironmentId)
  const { data: environments } = useEnvironmentList(projectId)
  const { data: projectRows } = useProjectVariableList(projectId)
  const { data: globalRows } = useGlobalVariableList()
  const { data: overrideRows } = useVariableOverrideList(projectId)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  // A session value (set from a chip; browser only) has no saved row, so it was never switched: its
  // credential-looking name keeps it masked even when every saved copy of the key says "not secret".
  const sessionRows = useMemo(
    () => Object.keys(sessionOverrides).map((key) => ({ key, is_secret: null })),
    [sessionOverrides],
  )

  const environmentIds = useMemo(() => {
    const ids = (environments ?? []).filter((env) => !env.is_local).map((env) => env.id)
    if (environmentId && !ids.includes(environmentId)) ids.push(environmentId)
    return ids
  }, [environments, environmentId])
  const environmentLists = useQueries({
    queries: environmentIds.map((id) => ({
      queryKey: environmentVariableQueryKey(id),
      queryFn: () => listEnvironmentVariables(id),
      staleTime: 0,
    })),
    combine: lists,
  })

  return useMemo(
    () => buildSecretKeyTest(
      projectRows ?? [],
      ...environmentLists.map((rows) => rows ?? []),
      globalRows ?? [],
      overrideRows ?? [],
      sessionRows,
      extraRows ?? [],
    ),
    [projectRows, environmentLists, globalRows, overrideRows, sessionRows, extraRows],
  )
}
