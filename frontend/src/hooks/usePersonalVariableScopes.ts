import { useMemo } from 'react'
import { buildOverrideMap, buildVariableMap } from '@/lib/interpolation'
import { useGlobalVariableList, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import type { GlobalVariable, VariableOverride } from '@/types/variable'

const EMPTY_GLOBALS: GlobalVariable[] = []
const EMPTY_OVERRIDES: VariableOverride[] = []

/**
 * The signed-in user's two private variable scopes, ready to slot into a resolution
 * chain. Every resolver uses the same order:
 *
 *   Session → Your overrides → Active Environment → Project → Global
 *
 * `overrideScope` is scoped to `projectId` (overrides belong to one project); pass the
 * same project id the caller resolves env/project variables against.
 */
export function usePersonalVariableScopes(projectId: string | null) {
  const { data: globalRows = EMPTY_GLOBALS } = useGlobalVariableList()
  const { data: overrideRows = EMPTY_OVERRIDES } = useVariableOverrideList(projectId)

  const globalScope = useMemo(
    () => buildVariableMap(globalRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
    [globalRows],
  )
  const overrideScope = useMemo(() => buildOverrideMap(overrideRows), [overrideRows])

  return { globalScope, overrideScope, globalRows, overrideRows }
}
