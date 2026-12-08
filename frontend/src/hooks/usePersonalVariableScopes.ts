import { useMemo } from 'react'
import { applicableOverrides, buildOverrideMap, buildVariableMap } from '@/lib/interpolation'
import { useGlobalVariableList, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import type { GlobalVariable, VariableOverride } from '@/types/variable'

const EMPTY_GLOBALS: GlobalVariable[] = []
const EMPTY_OVERRIDES: VariableOverride[] = []

/**
 * The signed-in user's two private variable scopes, ready to slot into a resolution
 * chain. Every resolver uses the same order:
 *
 *   Session → Your overrides → Active Environment → Project → Global
 *
 * `overrideScope` is scoped to `projectId` (overrides belong to one project) and to that
 * project's governing environment: its own overrides beat the all-environments ones, and
 * other environments' overrides don't apply (VAR-01). `overrideRows` holds the applicable
 * rows in that priority order — read the first one with a value per key. Pass the same
 * project id the caller resolves env/project variables against. A caller resolving against another
 * environment than the selected one names it in `targetEnvironmentId`.
 */
export function usePersonalVariableScopes(projectId: string | null, targetEnvironmentId?: string | null) {
  const { data: globalRows = EMPTY_GLOBALS } = useGlobalVariableList()
  const { data: allOverrideRows = EMPTY_OVERRIDES } = useVariableOverrideList(projectId)
  const { environmentId } = useGoverningEnvironment(projectId, targetEnvironmentId)

  const globalScope = useMemo(
    () => buildVariableMap(globalRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
    [globalRows],
  )
  const overrideRows = useMemo(() => applicableOverrides(allOverrideRows, environmentId), [allOverrideRows, environmentId])
  const overrideScope = useMemo(() => buildOverrideMap(allOverrideRows, environmentId), [allOverrideRows, environmentId])

  return { globalScope, overrideScope, globalRows, overrideRows }
}
