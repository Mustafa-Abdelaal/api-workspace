import { useMemo } from 'react'
import { Plus, Workflow } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import type { Endpoint } from '@/types/endpoint'

interface ContractWorkflowUsageProps {
  endpoint: Endpoint
}

/**
 * "Used in N workflows" plus the Add-to-workflow shortcut, shown at the end of the endpoint's view
 * row in Contract mode — it used to take a full-width band at the top of the Contract view.
 * Add to workflow is offered to every member: Workflows are member-level (ADR 025).
 */
export function ContractWorkflowUsage({ endpoint }: ContractWorkflowUsageProps) {
  const openTab = useUIStore((s) => s.openTab)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const setPendingScenarioSeed = useUIStore((s) => s.setPendingScenarioSeed)

  // Workflow-as-a-Tab (P2-7) — opens a new Workflow tab pre-seeded with this Endpoint,
  // instead of the dialog ScenarioSuiteFormModal used to open. `tabId` is a client-only
  // temp uuid until the user saves — see store.ts's `scenarioDrafts`/`pendingScenarioSeed`.
  function handleAddToWorkflow() {
    const tabId = crypto.randomUUID()
    setPendingScenarioSeed(tabId, { initialEndpoint: endpoint })
    openTab({ type: 'scenario', id: tabId, endpointId: '', projectId: endpoint.project_id })
    setScenarioTabViewMode(tabId, 'edit')
  }

  // P1-14 — "Used in N Workflows" reuses the already-loaded scenario_steps.endpoint_id link;
  // no new query, no new data model (useScenarioSuiteList already eager-loads `steps`).
  const { data: scenarioSuites = [] } = useScenarioSuiteList(endpoint.project_id)
  const workflowCount = useMemo(
    () => scenarioSuites.filter((suite) => suite.steps.some((step) => step.endpoint_id === endpoint.id)).length,
    [scenarioSuites, endpoint.id],
  )

  const usageLabel = workflowCount > 0
    ? `Used in ${workflowCount} workflow${workflowCount === 1 ? '' : 's'}`
    : 'Not used in any workflow yet'

  return (
    <div className="ml-auto flex items-center gap-1 min-w-0 pl-3">
      <span className="flex items-center gap-1.5 min-w-0 text-xs text-muted-foreground">
        <Workflow size={12} className="shrink-0" aria-hidden="true" />
        <span className="truncate" title={usageLabel}>{usageLabel}</span>
      </span>
      <button
        type="button"
        className="shrink-0 h-6 px-2 rounded-md flex items-center gap-1 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors"
        onClick={handleAddToWorkflow}
      >
        <Plus size={12} aria-hidden="true" />
        Add to workflow
      </button>
    </div>
  )
}
