import { useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentList, useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useGlobalVariableList, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { buildEnvironmentScope, buildVariableMap } from '@/lib/interpolation'

/** The full variable scope chain for a project, in resolution order — Session → your
 *  overrides → governing Environment → Project → Global — the same chain
 *  `useExecuteRequest` resolves a Send against. For read-side resolution (previews,
 *  unresolved-variable checks, mapping recorded values back to templates);
 *  `useExecuteRequest` builds its own so a token refresh can rebuild from fresh rows. */
export function useVariableScopes(projectId: string | null): Array<Record<string, string>> {
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const { environmentId } = useGoverningEnvironment(projectId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)

  return useMemo(
    () => [
      sessionOverrides,
      overrideScope,
      buildEnvironmentScope(envVarRows, projectVarRows),
      buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      globalScope,
    ],
    [sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope],
  )
}

/** True while any query behind `useVariableScopes(projectId)` is still on its first load, so a name that is
 *  unresolved only because its value has not arrived yet (the first switch to an environment not cached)
 *  is not mistaken for a missing one. A disabled query (no project) is not loading. */
export function useVariableScopesLoading(projectId: string | null): boolean {
  const { environmentId } = useGoverningEnvironment(projectId)
  const environments = useEnvironmentList(projectId)
  const projectVariables = useProjectVariableList(projectId)
  const environmentVariables = useEnvironmentVariableList(environmentId)
  const globals = useGlobalVariableList()
  const overrides = useVariableOverrideList(projectId)
  return (
    environments.isLoading ||
    projectVariables.isLoading ||
    environmentVariables.isLoading ||
    globals.isLoading ||
    overrides.isLoading
  )
}
