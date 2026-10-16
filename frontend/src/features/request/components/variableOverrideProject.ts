import { createContext, useContext } from 'react'
import { useUIStore } from '@/lib/store'

/**
 * The project a `{{var}}` chip's override field saves to (VAR-01). Surfaces tied to a
 * fixed project that can differ from the sidebar's selection — an endpoint tab
 * (`RequestPanel`) or a Workflow (`ScenarioSuiteEditView`) — provide theirs, for the same
 * reason they pass an explicit `projectId` to `useAllVariableSuggestions` (audit F-V2).
 * Everything else (Variables panel, Project Settings, Scratchpad) uses the selected project.
 */
export const VariableOverrideProjectContext = createContext<string | null>(null)

export function useVariableOverrideProjectId(): string | null {
  const provided = useContext(VariableOverrideProjectContext)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  return provided ?? selectedProjectId
}
