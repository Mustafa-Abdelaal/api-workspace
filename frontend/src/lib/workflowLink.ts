import { useUIStore, type ScenarioTabViewMode, type WorkspaceTab } from '@/lib/store'
import { isSavedWorkflowId } from '@/lib/workflowId'

export { isSavedWorkflowId }

/** The address-bar query for an open saved Workflow tab: `?p=&w=`, plus `&run=` only while
 *  the tab is in Run view with a run row expanded (linked). `null` for everything else, so
 *  the live URL mirror leaves endpoint/project/scratchpad tabs as they were. */
export function workflowLinkQuery(tab: WorkspaceTab, viewMode: ScenarioTabViewMode, linkedRunId: string | null): string | null {
  if (tab.type !== 'scenario') return null
  if (!isSavedWorkflowId(tab.id)) return null
  const params = new URLSearchParams({ p: tab.projectId, w: tab.id })
  if (viewMode === 'run' && linkedRunId) params.set('run', linkedRunId)
  return params.toString()
}

/** Consumes a one-time deep link: `?p=<project>&w=<workflow>` (optionally `&run=`). Opens
 *  the Workflow tab, selects its project, and — with `run=` — switches the tab to Run view
 *  and records the linked run. Returns false (and opens nothing) when `p` or `w` is missing.
 *  The caller strips the params afterwards with `setSearchParams({}, { replace: true })`. */
export function openWorkflowFromLink(params: URLSearchParams): boolean {
  const projectId = params.get('p')
  const workflowId = params.get('w')
  if (!projectId || !workflowId) return false
  const runId = params.get('run') || undefined

  const store = useUIStore.getState()
  store.setSelectedProject(projectId)
  store.openTab({ type: 'scenario', id: workflowId, endpointId: '', projectId })
  if (runId) {
    store.setScenarioTabViewMode(workflowId, 'run')
    store.setScenarioLinkedRun(workflowId, runId)
  }
  return true
}

/** Live mirror for Workflow tabs: the address bar reads `?p=&w=` (plus `&run=` for a linked
 *  run) for whatever Workflow tab is active, via `replace` — never `push`. */
export function useWorkflowLinkQuery(tab: WorkspaceTab | null): string | null {
  // Run the selectors unconditionally so the hook order never changes between renders,
  // even when there is no active tab yet.
  const viewMode = useUIStore((s) => s.activeScenarioTabViewMode[tab?.id ?? ''] ?? 'edit')
  const linkedRunId = useUIStore((s) => s.scenarioLinkedRunId[tab?.id ?? ''] ?? null)
  if (!tab) return null
  return workflowLinkQuery(tab, viewMode, linkedRunId)
}
