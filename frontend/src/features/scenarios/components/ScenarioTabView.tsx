import { useEffect, useRef } from 'react'
import { Pencil, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { ScenarioSuiteEditView } from '@/features/scenarios/components/ScenarioSuiteEditView'
import { ScenarioRunView } from '@/features/scenarios/components/ScenarioRunView'
import { isSavedWorkflowId } from '@/lib/workflowLink'
import { useUIStore } from '@/lib/store'
import { VariableOverrideProjectContext } from '@/features/request/components/variableOverrideProject'
import type { ScenarioSuite } from '@/types/scenario'

interface ScenarioTabViewProps {
  tabId: string
  projectId: string
}

/** Workflow-as-a-Tab (P2-7, 2026-08-20 UX audit §21). Hosts the Edit/Run view-mode toggle
 *  for one Workflow tab — `tabId` resolves against the project's suite list: a match means
 *  edit mode (an existing, persisted Workflow); no match means create mode (`tabId` is a
 *  client-only temp uuid for an unsaved new Workflow — see `store.ts`'s `scenarioDrafts`).
 *  Create-mode seeds (an "Add to Workflow" endpoint, or a starter template) are read by
 *  `ScenarioSuiteEditView` directly from `store.ts`'s `pendingScenarioSeed`, not threaded
 *  through here — see that file. */
export function ScenarioTabView({ tabId, projectId }: ScenarioTabViewProps) {
  const { data: suites, isLoading } = useScenarioSuiteList(projectId)
  const suite = suites?.find((s) => s.id === tabId)
  const viewMode = useUIStore((s) => s.activeScenarioTabViewMode[tabId] ?? 'edit')
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const openTab = useUIStore((s) => s.openTab)
  const closeTab = useUIStore((s) => s.closeTab)
  const discardScenarioDraft = useUIStore((s) => s.discardScenarioDraft)
  const runTabRef = useRef<HTMLButtonElement>(null)
  const editTabRef = useRef<HTMLButtonElement>(null)

  // A link to a saved Workflow whose suite is gone (deleted, or in another project) must not
  // open a blank create form: once the suite list has loaded and doesn't contain this tab's
  // saved id, close the tab instead. Placed before the is-loading return so the hook always
  // runs; a failed list (suites still undefined) deliberately does not close a good tab.
  // `remember: false` — an app-driven close must not land on the Reopen Closed Tab list.
  useEffect(() => {
    if (suites !== undefined && suite === undefined && isSavedWorkflowId(tabId)) {
      closeTab(tabId, { remember: false })
    }
  }, [suites, suite, tabId, closeTab])

  // Gate on the suite list actually having loaded before deciding create-vs-edit — without
  // this, a real (already-saved) suite whose list query hasn't resolved yet would briefly
  // read as "not found" (undefined) and flash the create-mode form for an existing Workflow.
  if (isLoading) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2 p-4">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  function handleSaved(created: ScenarioSuite) {
    if (!suite) {
      // Create mode: swap this tab's client-only temp id for the real, persisted suite id —
      // the new tab re-seeds its draft fresh from the server response (defaultForm(created)
      // inside ScenarioSuiteEditView) rather than carrying over the temp draft object.
      closeTab(tabId, { remember: false })
      discardScenarioDraft(tabId)
      openTab({ type: 'scenario', id: created.id, endpointId: '', projectId: created.project_id })
      setScenarioTabViewMode(created.id, 'run')
    } else {
      setScenarioTabViewMode(tabId, 'run')
    }
  }

  // What actually renders — a stored 'run' for a tab whose suite no longer resolves falls
  // back to the Edit view, so selection/focus must follow the rendered view, not the store.
  const effectiveMode = viewMode === 'run' && suite ? 'run' : 'edit'
  const runTabId = `${tabId}-workflow-run-tab`
  const editTabId = `${tabId}-workflow-edit-tab`
  const panelId = `${tabId}-workflow-panel`

  // WAI-ARIA tabs keyboard pattern (roving tabindex): arrows toggle between the two views,
  // Home/End jump to Run/Edit. Inert until the workflow is saved, since Run is disabled.
  function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !suite) return
    e.preventDefault()
    const target = e.key === 'Home' ? 'run' : e.key === 'End' ? 'edit' : effectiveMode === 'run' ? 'edit' : 'run'
    setScenarioTabViewMode(tabId, target)
    ;(target === 'run' ? runTabRef : editTabRef).current?.focus()
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        className="h-8 shrink-0 flex items-center gap-0.5 px-3 border-b border-border bg-background"
        role="tablist"
        aria-label="Workflow view mode"
        onKeyDown={handleTabKeyDown}
      >
        {/* Run leads, matching the endpoint tab strip's Run-first order (WorkspacePage.tsx)
            so "Run = Discovery" reads the same way for both tab types (2026-08-22 UX audit
            follow-up). The second tab keeps its own "Edit" name rather than borrowing
            "Contract" — a Workflow's editable surface is an ordered list of steps with their
            own thread counts/assertions, not a static request/response contract, so the
            Contract vocabulary would misdescribe what this tab actually does. */}
        <button
          ref={runTabRef}
          id={runTabId}
          type="button"
          role="tab"
          aria-selected={effectiveMode === 'run'}
          aria-controls={panelId}
          tabIndex={effectiveMode === 'run' ? 0 : -1}
          disabled={!suite}
          title={!suite ? 'Save the workflow first' : undefined}
          className={cn(
            'flex items-center gap-1.5 px-2.5 h-6 rounded text-xs font-medium transition-colors',
            // Same accent treatment as the endpoint tab's Run/Contract/Examples/History row
            // (WorkspacePage.tsx) — DESIGN.md's top-level tab row, not a neutral gray pill.
            effectiveMode === 'run'
              ? 'bg-primary/6 dark:bg-primary/10 text-primary'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
            !suite && 'opacity-40 cursor-not-allowed',
          )}
          onClick={() => suite && setScenarioTabViewMode(tabId, 'run')}
        >
          <Play size={10} />
          Run
        </button>
        <button
          type="button"
          ref={editTabRef}
          id={editTabId}
          role="tab"
          aria-selected={effectiveMode === 'edit'}
          aria-controls={panelId}
          tabIndex={effectiveMode === 'edit' ? 0 : -1}
          className={cn(
            'flex items-center gap-1.5 px-2.5 h-6 rounded text-xs font-medium transition-colors',
            effectiveMode === 'edit'
              ? 'bg-primary/6 dark:bg-primary/10 text-primary'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => setScenarioTabViewMode(tabId, 'edit')}
        >
          <Pencil size={10} />
          Edit
        </button>
      </div>

      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={effectiveMode === 'run' ? runTabId : editTabId}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        {effectiveMode === 'run' && suite ? (
          <ScenarioRunView suite={suite} />
        ) : (
          // A step field's `{{var}}` chip saves overrides to this Workflow's project (VAR-01).
          <VariableOverrideProjectContext.Provider value={projectId}>
            <ScenarioSuiteEditView
              tabId={tabId}
              projectId={projectId}
              suite={suite}
              onSaved={handleSaved}
            />
          </VariableOverrideProjectContext.Provider>
        )}
      </div>
    </div>
  )
}
