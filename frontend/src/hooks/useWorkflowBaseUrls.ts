import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { listEnvironmentVariables } from '@/features/variables/api'
import { environmentVariableQueryKey, useEnvironmentList, useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useUIStore } from '@/lib/store'
import { buildOverrideMap, buildVariableMap, isReservedBaseUrlKey, resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { combineBaseAndPath, hasUnresolvedVariable } from '@/lib/urlUtils'
import type { StepUrlContext } from '@/lib/stepDraft'
import type { EnvironmentVariable, VariableOverride } from '@/types/variable'

const EMPTY_OVERRIDES: VariableOverride[] = []

// Module-level, so `useQueries` keeps the combined array stable while no result changes.
function combineVariableLists(results: Array<{ data?: EnvironmentVariable[] }>): Array<EnvironmentVariable[] | undefined> {
  return results.map((r) => r.data)
}

function rowsToScope(rows: Array<{ key: string; value: string | null }>): Record<string, string> {
  return buildVariableMap(rows.filter((v) => !isReservedBaseUrlKey(v.key)).map((v) => ({ key: v.key, value: v.value ?? '' })))
}

/** What a Workflow on `projectId` resolves step URLs against: the project's Base URL and the
 * same scope list a run uses (Session → overrides → governing environment → Project → Global,
 * `useRunScenarioSuite`), so the URL the card and the Run plan show is the one a run sends to
 * (UX-workflow-step-host-frozen). Pass it to `resolvedStepUrl`. */
export function useWorkflowUrlContext(projectId: string): StepUrlContext {
  const { data: projects } = useProjectList()
  const projectBaseUrl = projects?.find((p) => p.id === projectId)?.base_url ?? ''
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const { environmentId } = useGoverningEnvironment(projectId)
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  return useMemo(
    () => ({
      projectBaseUrl,
      scopes: [sessionOverrides, overrideScope, rowsToScope(envVarRows), rowsToScope(projectVarRows), globalScope],
    }),
    [projectBaseUrl, sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope],
  )
}

/** The Base URL resolved for each of the project's environments (and for no environment),
 * normalised the way `combineBaseAndPath` wrote it into old step URLs, de-duplicated, keeping
 * only absolute ones with nothing left unresolved. A step saved before endpoint steps stored
 * their path has one of these hosts baked into its URL; the divergence note offers to strip it
 * (UX-workflow-step-host-frozen). `enabled` is false while no step could carry one, so the
 * per-environment variable lists are only fetched when they're needed. */
export function useEnvironmentBaseUrls(projectId: string, enabled: boolean): string[] {
  const { data: projects } = useProjectList()
  const projectBaseUrl = projects?.find((p) => p.id === projectId)?.base_url ?? ''
  const { data: environments = [] } = useEnvironmentList(projectId)
  const { globalScope } = usePersonalVariableScopes(projectId)
  const { data: overrideRows = EMPTY_OVERRIDES } = useVariableOverrideList(projectId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  // Same query keys as `useEnvironmentVariableList`, so an environment already open elsewhere is a cache hit.
  const envVarData = useQueries({
    queries: environments.map((env) => ({
      queryKey: environmentVariableQueryKey(env.id),
      queryFn: () => listEnvironmentVariables(env.id),
      enabled: enabled && !!projectBaseUrl,
    })),
    combine: combineVariableLists,
  })

  return useMemo(() => {
    if (!enabled || !projectBaseUrl) return []
    const projectScope = rowsToScope(projectVarRows)
    const candidates: string[] = [
      resolveEffectiveBaseUrl(projectBaseUrl, [buildOverrideMap(overrideRows, null), projectScope, globalScope]),
    ]
    environments.forEach((env, i) => {
      const rows = envVarData[i]
      // An environment whose variables haven't loaded (or failed to) offers nothing yet.
      if (!rows) return
      candidates.push(
        resolveEffectiveBaseUrl(projectBaseUrl, [buildOverrideMap(overrideRows, env.id), rowsToScope(rows), projectScope, globalScope]),
      )
    })
    const bases = new Set<string>()
    for (const base of candidates) {
      const trimmed = base.trim()
      if (!/^https?:\/\/[^/]/i.test(trimmed) || hasUnresolvedVariable(trimmed)) continue
      bases.add(combineBaseAndPath(trimmed, '').replace(/\/+$/, ''))
    }
    return Array.from(bases)
  }, [enabled, projectBaseUrl, environments, overrideRows, projectVarRows, globalScope, envVarData])
}
