import type { ScenarioTabViewMode } from '@/lib/store'

/** Which Workflow tabs were left on Run, per browser and user, like the open tabs (UX-restore-workflow-view). */
const WORKFLOW_VIEWS_KEY = 'postboy:workflow-run-tabs'

function workflowViewsStorageKey(userId: string | null): string {
  return `${WORKFLOW_VIEWS_KEY}:${userId ?? '__anonymous__'}`
}

/** The remembered Run/Edit view per Workflow tab id. Only Run tabs are stored — Edit is the default — so
 *  each saved id maps to `'run'`. Returns `{}` for a missing, unreadable or non-array value. */
export function readPersistedWorkflowViews(userId: string | null): Record<string, ScenarioTabViewMode> {
  try {
    const raw = localStorage.getItem(workflowViewsStorageKey(userId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return {}
    const views: Record<string, ScenarioTabViewMode> = {}
    for (const id of parsed) {
      if (typeof id === 'string') views[id] = 'run'
    }
    return views
  } catch {
    return {}
  }
}

/** Writes the ids whose mode is `'run'`, removing the key when there are none. */
export function persistWorkflowViews(userId: string | null, views: Record<string, ScenarioTabViewMode>): void {
  try {
    const runIds = Object.entries(views)
      .filter(([, mode]) => mode === 'run')
      .map(([id]) => id)
    if (runIds.length === 0) {
      localStorage.removeItem(workflowViewsStorageKey(userId))
    } else {
      localStorage.setItem(workflowViewsStorageKey(userId), JSON.stringify(runIds))
    }
  } catch {
    // Storage full or blocked: the view is simply not remembered.
  }
}
