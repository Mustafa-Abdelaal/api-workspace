import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { listEnvironmentVariables } from '@/features/variables/api'
import { environmentVariableQueryKey, useEnvironmentList, useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useGlobalVariableList, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useUIStore } from '@/lib/store'
import { buildEnvironmentScope, buildOverrideMap, buildVariableMap, isReservedBaseUrlKey, resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { combineBaseAndPath, hasUnresolvedVariable } from '@/lib/urlUtils'
import type { StepUrlContext } from '@/lib/stepDraft'
import type { EnvironmentBaseUrl } from '@/lib/scratchpadSave'
import type { EnvironmentVariable, VariableOverride } from '@/types/variable'

const EMPTY_OVERRIDES: VariableOverride[] = []

// Module-level, so `useQueries` keeps the combined result stable while no result changes.
function combineVariableLists(
  results: Array<{ data?: EnvironmentVariable[]; isSuccess: boolean; isError: boolean }>,
): { data: Array<EnvironmentVariable[] | undefined>; settled: boolean } {
  return { data: results.map((r) => r.data), settled: results.every((r) => r.isSuccess || r.isError) }
}

function rowsToScope(rows: Array<{ key: string; value: string | null }>): Record<string, string> {
  return buildVariableMap(rows.filter((v) => !isReservedBaseUrlKey(v.key)).map((v) => ({ key: v.key, value: v.value ?? '' })))
}

/** `rowsToScope` for an environment: an empty value the project also defines is left out, so the
 *  project variable applies (`buildEnvironmentScope`). */
function rowsToEnvironmentScope(
  rows: Array<{ key: string; value: string | null }>,
  projectRows: Array<{ key: string; value: string | null }>,
): Record<string, string> {
  return buildEnvironmentScope(rows.filter((v) => !isReservedBaseUrlKey(v.key)), projectRows)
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
      scopes: [sessionOverrides, overrideScope, rowsToEnvironmentScope(envVarRows, projectVarRows), rowsToScope(projectVarRows), globalScope],
    }),
    [projectBaseUrl, sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope],
  )
}

/** The Base URL resolved for each of the project's environments (and for no environment,
 * `environmentId: null`), normalised the way `combineBaseAndPath` wrote it into old step URLs,
 * keeping only absolute ones with nothing left unresolved. An environment whose variables
 * haven't loaded offers nothing yet. `enabled` is false while nothing needs them, so the
 * per-environment variable lists are only fetched when they're needed. `settled` is true once the
 * environment list and every environment's variables have loaded (or failed). Saving a Scratchpad
 * request uses it to find the environment that resolves the host it was sent to
 * (UX-scratchpad-save-flow). */
export function useEnvironmentBaseUrlEntries(
  projectId: string,
  enabled: boolean,
): { entries: EnvironmentBaseUrl[]; settled: boolean; unknownEnvironmentIds: string[] } {
  const { data: projects } = useProjectList()
  const projectBaseUrl = projects?.find((p) => p.id === projectId)?.base_url ?? ''
  const { data: environments = [], isSuccess: envListLoaded, isError: envListFailed } = useEnvironmentList(projectId)
  const { globalScope } = usePersonalVariableScopes(projectId)
  const globals = useGlobalVariableList()
  const overrides = useVariableOverrideList(projectId)
  const projectVars = useProjectVariableList(projectId)
  const overrideRows = overrides.data ?? EMPTY_OVERRIDES
  const projectVarRows = useMemo(() => projectVars.data ?? [], [projectVars.data])
  // Same query keys as `useEnvironmentVariableList`, so an environment already open elsewhere is a cache hit.
  const { data: envVarData, settled: envVarsSettled } = useQueries({
    queries: environments.map((env) => ({
      queryKey: environmentVariableQueryKey(env.id),
      queryFn: () => listEnvironmentVariables(env.id),
      enabled: enabled && !!projectBaseUrl,
    })),
    combine: combineVariableLists,
  })

  const done = (q: { isSuccess: boolean; isError: boolean }) => q.isSuccess || q.isError
  const settled = !enabled || !projectBaseUrl || (
    (envListLoaded || envListFailed) && envVarsSettled && done(globals) && done(overrides) && done(projectVars)
  )
  const entries = useMemo(() => {
    if (!enabled || !projectBaseUrl) return []
    const projectScope = rowsToScope(projectVarRows)
    const candidates: Array<{ environmentId: string | null; base: string }> = [
      { environmentId: null, base: resolveEffectiveBaseUrl(projectBaseUrl, [buildOverrideMap(overrideRows, null), projectScope, globalScope]) },
    ]
    environments.forEach((env, i) => {
      const rows = envVarData[i]
      if (!rows) return
      candidates.push({
        environmentId: env.id,
        base: resolveEffectiveBaseUrl(projectBaseUrl, [buildOverrideMap(overrideRows, env.id), rowsToEnvironmentScope(rows, projectVarRows), projectScope, globalScope]),
      })
    })
    const entries: EnvironmentBaseUrl[] = []
    for (const { environmentId, base } of candidates) {
      const trimmed = base.trim()
      if (!/^https?:\/\/[^/]/i.test(trimmed) || hasUnresolvedVariable(trimmed)) continue
      entries.push({ environmentId, baseUrl: combineBaseAndPath(trimmed, '').replace(/\/+$/, '') })
    }
    return entries
  }, [enabled, projectBaseUrl, environments, overrideRows, projectVarRows, globalScope, envVarData])
  // The environments whose Base URL is not known (yet): their variables are still loading or failed to
  // load, or a list every environment's Base URL resolves against (the projects, the personal and project
  // variables) is. Empty when the project has no Base URL.
  const sharedKnown = globals.isSuccess && overrides.isSuccess && projectVars.isSuccess
  const unknownEnvironmentIds = useMemo(
    () => {
      if (!enabled || (projects !== undefined && !projectBaseUrl)) return []
      return environments.filter((_, i) => projects === undefined || !sharedKnown || !envVarData[i]).map((env) => env.id)
    },
    [enabled, projects, projectBaseUrl, environments, sharedKnown, envVarData],
  )
  return { entries, settled, unknownEnvironmentIds }
}

/** The distinct Base URLs of `useEnvironmentBaseUrlEntries`. A step saved before endpoint steps
 * stored their path has one of these hosts baked into its URL; the divergence note offers to
 * strip it (UX-workflow-step-host-frozen). */
export function useEnvironmentBaseUrls(projectId: string, enabled: boolean): string[] {
  const { entries } = useEnvironmentBaseUrlEntries(projectId, enabled)
  return useMemo(() => Array.from(new Set(entries.map((e) => e.baseUrl))), [entries])
}
