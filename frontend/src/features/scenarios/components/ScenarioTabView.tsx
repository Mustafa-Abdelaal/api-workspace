import { Pencil, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { ScenarioSuiteEditView } from '@/features/scenarios/components/ScenarioSuiteEditView'
import { ScenarioRunView } from '@/features/scenarios/components/ScenarioRunView'
import { useUIStore } from '@/lib/store'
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
      closeTab(tabId)
      discardScenarioDraft(tabId)
      openTab({ type: 'scenario', id: created.id, endpointId: '', projectId: created.project_id })
      setScenarioTabViewMode(created.id, 'edit')
    } else {
      setScenarioTabViewMode(tabId, 'run')
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        className="h-8 shrink-0 flex items-center gap-0.5 px-3 border-b border-border bg-background"
        role="tablist"
        aria-label="Workflow view mode"
      >
        {/* Run leads, matching the endpoint tab strip's Run-first order (WorkspacePage.tsx)
            so "Run = Discovery" reads the same way for both tab types (2026-08-22 UX audit
            follow-up). The second tab keeps its own "Edit" name rather than borrowing
            "Contract" — a Workflow's editable surface is an ordered list of steps with their
            own thread counts/assertions, not a static request/response contract, so the
            Contract vocabulary would misdescribe what this tab actually does. */}
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'run'}
          disabled={!suite}
          title={!suite ? 'Save the workflow first' : undefined}
          className={cn(
            'flex items-center gap-1.5 px-2.5 h-6 rounded text-xs font-medium transition-colors',
            viewMode === 'run'
              ? 'bg-muted text-foreground'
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
          role="tab"
          aria-selected={viewMode === 'edit'}
          className={cn(
            'flex items-center gap-1.5 px-2.5 h-6 rounded text-xs font-medium transition-colors',
            viewMode === 'edit'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => setScenarioTabViewMode(tabId, 'edit')}
        >
          <Pencil size={10} />
          Edit
        </button>
      </div>

      {viewMode === 'run' && suite ? (
        <ScenarioRunView suite={suite} />
      ) : (
        <ScenarioSuiteEditView
          tabId={tabId}
          projectId={projectId}
          suite={suite}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}
