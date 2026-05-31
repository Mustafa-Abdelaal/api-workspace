import { useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'

export interface VariableSuggestion {
  key: string
  value: string
  scope: 'session' | 'env' | 'project' | 'global'
}

/**
 * Returns all defined variables across every scope, deduplicated by key.
 * Resolution order (highest priority first): session → env → project → global.
 * Each key appears only once — the entry from the winning scope.
 */
export function useAllVariableSuggestions(): VariableSuggestion[] {
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const globalVariables = useUIStore((s) => s.globalVariables)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)

  const { data: projectVars = [] } = useProjectVariableList(selectedProjectId)
  const { data: envVars = [] } = useEnvironmentVariableList(activeEnvironmentId)

  return useMemo(() => {
    const seen = new Set<string>()
    const suggestions: VariableSuggestion[] = []

    for (const [key, value] of Object.entries(sessionOverrides)) {
      const k = key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value, scope: 'session' })
    }

    for (const v of envVars) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value ?? '', scope: 'env' })
    }

    for (const v of projectVars) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value ?? '', scope: 'project' })
    }

    for (const v of globalVariables) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      suggestions.push({ key: k, value: v.value, scope: 'global' })
    }

    return suggestions
  }, [sessionOverrides, globalVariables, projectVars, envVars])
}
