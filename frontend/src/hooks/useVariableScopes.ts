import { useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { buildVariableMap } from '@/lib/interpolation'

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
      buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      globalScope,
    ],
    [sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope],
  )
}
