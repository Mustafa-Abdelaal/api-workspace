import { useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { usesProjectDefault } from '@/lib/interpolation'
import { DYNAMIC_VARIABLES } from '@/lib/dynamicVariables'

export interface VariableSuggestion {
  key: string
  value: string
  /** `'workflow'` is a name an earlier Workflow step extracts (WF-06) — only Workflow step
   * fields ever offer it; this hook never returns one. */
  scope: 'workflow' | 'session' | 'override' | 'env' | 'project' | 'global' | 'builtin'
  /** Whether the value is masked wherever suggestions show it (the Secret switch, else the name
   *  guess — `useSecretKeyTest`). Absent on a hand-made suggestion: `isSecretSuggestion` then guesses. */
  secret?: boolean
  /** A `'workflow'` name no run has produced a value for yet: the 1-based number of the earliest
   *  earlier step that extracts it. Its chip is amber ("set by step N — no value yet"). */
  pendingStep?: number
}

/** The built-in dynamic variables as suggestions: the last group of every `{{` popup. The value is
 * a hint, not what gets sent. Their names are reserved, so a list that appends these leaves out any
 * stored variable of the same name. */
export const BUILTIN_SUGGESTIONS: readonly VariableSuggestion[] = DYNAMIC_VARIABLES.map(
  (v) => ({ key: v.name, value: v.hint, scope: 'builtin', secret: false }),
)

/** For a field that holds a stored value or a variable's name: a built-in is only filled in when a
 * request is built from a template, so those fields never offer one. */
export function withoutBuiltins(suggestions: VariableSuggestion[]): VariableSuggestion[] {
  return suggestions.filter((s) => s.scope !== 'builtin')
}

/**
 * Returns all defined variables across every scope, deduplicated by key.
 * Resolution order (highest priority first): session → your overrides → env → project → global.
 * Each key appears only once — the entry from the winning scope. The four built-in dynamic
 * variables (`$guid`, …) are appended last with scope `'builtin'`.
 *
 * `projectId` should be passed explicitly by any surface tied to a specific open request tab
 * (e.g. `RequestPanel`'s children) rather than relying on the default — tabs persist across
 * project switches (`store.ts`), so the sidebar's `selectedProjectId` can diverge from the tab's
 * own project for as long as it stays open, making a chip render resolved/green against a
 * different project than dispatch actually resolves against (audit F-V2). Omit only for
 * surfaces that are themselves scoped to the currently-selected project (Project Settings tabs,
 * the Variables panel).
 */
export function useAllVariableSuggestions(projectId?: string): VariableSuggestion[] {
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const resolvedProjectId = projectId ?? selectedProjectId
  // Resolved against `resolvedProjectId`, not the raw global `activeEnvironmentId` —
  // same F-V2 reasoning already applied to `projectVars` above, extended to `envVars`
  // (F-V3): otherwise a chip could render resolved/green from a foreign project's
  // active environment.
  const { environmentId: activeEnvironmentId } = useGoverningEnvironment(resolvedProjectId)

  const { data: projectVars = [] } = useProjectVariableList(resolvedProjectId)
  const { data: envVars = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { globalRows: globalVariables, overrideRows } = usePersonalVariableScopes(resolvedProjectId)
  const isSecret = useSecretKeyTest(resolvedProjectId)

  return useMemo(() => {
    // Seeded with the reserved names: an earlier Postman import left empty `$guid`-style variables.
    const seen = new Set<string>(BUILTIN_SUGGESTIONS.map((s) => s.key))
    const suggestions: VariableSuggestion[] = []

    for (const [key, value] of Object.entries(sessionOverrides)) {
      const k = key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value, scope: 'session', secret: isSecret(k) })
    }

    for (const v of overrideRows) {
      const k = v.key.trim()
      // A blank override falls through to the shared value (see `buildOverrideMap`), so
      // it isn't the winning entry for its key yet.
      if (!k || !v.value || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value, scope: 'override', secret: isSecret(k) })
    }

    // An empty environment value defers to the project variable of the same key (Send's rule).
    const projectKeys = new Set(projectVars.map((v) => v.key.trim()))
    for (const v of envVars) {
      const k = v.key.trim()
      if (!k || seen.has(k) || usesProjectDefault(k, v.value, projectKeys)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value ?? '', scope: 'env', secret: isSecret(k) })
    }

    for (const v of projectVars) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value ?? '', scope: 'project', secret: isSecret(k) })
    }

    for (const v of globalVariables) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value ?? '', scope: 'global', secret: isSecret(k) })
    }

    return [...suggestions, ...BUILTIN_SUGGESTIONS]
  }, [sessionOverrides, overrideRows, globalVariables, projectVars, envVars, isSecret])
}

/** {@link useAllVariableSuggestions} without the built-ins — see {@link withoutBuiltins}. */
export function useStoredVariableSuggestions(projectId?: string): VariableSuggestion[] {
  const suggestions = useAllVariableSuggestions(projectId)
  return useMemo(() => withoutBuiltins(suggestions), [suggestions])
}
