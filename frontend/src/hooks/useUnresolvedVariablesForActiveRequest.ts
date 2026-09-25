import { useMemo } from 'react'
import { useUIStore, useActiveTab } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { buildVariableMap, interpolate } from '@/lib/interpolation'

const UNRESOLVED_VAR_RE = /\{\{([^}]+)}}/g

function collectUnresolved(value: string, scopes: Array<Record<string, string>>, into: Set<string>): void {
  const resolved = interpolate(value, scopes)
  for (const match of resolved.matchAll(UNRESOLVED_VAR_RE)) {
    into.add(match[1].trim())
  }
}

/** Every `{{key}}` still unresolved in the active tab's own draft (URL, body, enabled
 * headers) against the same session/overrides/env/project/global scope chain `useExecuteRequest`
 * resolves against — the persistent top-bar counterpart to the Workflow pre-flight
 * check's blocking banner (2026-08-20 UX audit P2-11 remainder), surfaced before the
 * user presses Send rather than only after a failed request. Auth-injected values are
 * not included — those are resolved separately at dispatch time and never introduce a
 * user-authored `{{var}}` token of their own. */
export function useUnresolvedVariablesForActiveRequest(): string[] {
  const activeTab = useActiveTab()
  const isProjectRequestTab = activeTab?.type === 'endpoint' || activeTab?.type === 'example'
  const tabId = isProjectRequestTab || activeTab?.type === 'scratchpad' ? activeTab.id : null
  const projectId = isProjectRequestTab ? activeTab.projectId : null

  const draft = useUIStore((s) => (tabId ? s.requestDrafts[tabId] : undefined))
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)

  const { environmentId } = useGoverningEnvironment(projectId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)

  return useMemo(() => {
    if (!draft) return []

    const scopes = [
      sessionOverrides,
      overrideScope,
      buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      globalScope,
    ]

    const unresolved = new Set<string>()
    collectUnresolved(draft.url, scopes, unresolved)
    if (draft.body) collectUnresolved(draft.body, scopes, unresolved)
    for (const header of draft.headers) {
      if (header.enabled) collectUnresolved(header.value, scopes, unresolved)
    }
    return Array.from(unresolved)
  }, [draft, sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope])
}
