import { useMemo, useRef, useState } from 'react'
import { ChevronDown, Plus, Workflow } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Endpoint } from '@/types/endpoint'
import type { ScenarioSuite } from '@/types/scenario'

interface ContractWorkflowUsageProps {
  endpoint: Endpoint
}

const ITEM_CLASS =
  'w-full h-7 px-2 rounded-md flex items-center gap-2 text-left text-xs text-foreground hover:bg-muted/60 focus-visible:bg-muted/60 outline-none transition-colors'

/**
 * "Used in N workflows" (a list of them, each opens in Run) plus the Add-to-workflow menu (a new
 * workflow, or one of the project's existing ones), shown at the end of the endpoint's view row in
 * Contract mode — it used to take a full-width band at the top of the Contract view.
 * Both are offered to every member: Workflows are member-level (ADR 025).
 */
export function ContractWorkflowUsage({ endpoint }: ContractWorkflowUsageProps) {
  const openTab = useUIStore((s) => s.openTab)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const setPendingScenarioSeed = useUIStore((s) => s.setPendingScenarioSeed)
  const [menuOpen, setMenuOpen] = useState(false)
  const [usedOpen, setUsedOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const filterRef = useRef<HTMLInputElement>(null)

  // Workflow-as-a-Tab (P2-7) — opens a new Workflow tab pre-seeded with this Endpoint,
  // instead of the dialog ScenarioSuiteFormModal used to open. `tabId` is a client-only
  // temp uuid until the user saves — see store.ts's `scenarioDrafts`/`pendingScenarioSeed`.
  function handleAddToNewWorkflow() {
    const tabId = crypto.randomUUID()
    setPendingScenarioSeed(tabId, { initialEndpoints: [endpoint] })
    openTab({ type: 'scenario', id: tabId, endpointId: '', projectId: endpoint.project_id })
    setScenarioTabViewMode(tabId, 'edit')
    setMenuOpen(false)
  }

  // The endpoint becomes one more open step on the workflow's draft; it stays unsaved until Save,
  // like a new workflow. An append still waiting for that tab (clicked twice) is kept.
  function handleAddToExisting(suite: ScenarioSuite) {
    const waiting = useUIStore.getState().pendingScenarioSeed[suite.id]?.appendEndpoints ?? []
    setPendingScenarioSeed(suite.id, { appendEndpoints: [...waiting, endpoint] })
    openTab({ type: 'scenario', id: suite.id, endpointId: '', projectId: endpoint.project_id })
    setScenarioTabViewMode(suite.id, 'edit')
    setMenuOpen(false)
  }

  function handleOpenUsed(suite: ScenarioSuite) {
    openTab({ type: 'scenario', id: suite.id, endpointId: '', projectId: endpoint.project_id })
    setScenarioTabViewMode(suite.id, 'run')
    setUsedOpen(false)
  }

  // P1-14 — "Used in N Workflows" reuses the already-loaded scenario_steps.endpoint_id link;
  // no new query, no new data model (useScenarioSuiteList already eager-loads `steps`).
  const { data: scenarioSuites = [] } = useScenarioSuiteList(endpoint.project_id)
  const usedIn = useMemo(
    () => scenarioSuites.filter((suite) => suite.steps.some((step) => step.endpoint_id === endpoint.id)),
    [scenarioSuites, endpoint.id],
  )
  const workflowCount = usedIn.length
  const visibleSuites = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    return needle ? scenarioSuites.filter((suite) => suite.name.toLowerCase().includes(needle)) : scenarioSuites
  }, [scenarioSuites, filter])

  const usageLabel = workflowCount > 0
    ? `Used in ${workflowCount} workflow${workflowCount === 1 ? '' : 's'}`
    : 'Not used in any workflow yet'

  return (
    <div className="ml-auto flex items-center gap-1 min-w-0 pl-3">
      {workflowCount > 0 ? (
        <Popover open={usedOpen} onOpenChange={setUsedOpen}>
          <PopoverTrigger
            className="flex items-center gap-1.5 min-w-0 h-6 px-1.5 rounded-md text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
            title={usageLabel}
          >
            <Workflow size={12} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{usageLabel}</span>
          </PopoverTrigger>
          <PopoverContent className="w-56 p-1" align="end">
            <ul aria-label="Workflows using this endpoint" className="max-h-64 overflow-y-auto">
              {usedIn.map((suite) => (
                <li key={suite.id}>
                  <button type="button" className={ITEM_CLASS} onClick={() => handleOpenUsed(suite)}>
                    <Workflow size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{suite.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : (
        <span className="flex items-center gap-1.5 min-w-0 text-xs text-muted-foreground">
          <Workflow size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate" title={usageLabel}>{usageLabel}</span>
        </span>
      )}
      <Popover
        open={menuOpen}
        onOpenChange={(open) => {
          setMenuOpen(open)
          if (open) setFilter('')
        }}
      >
        <PopoverTrigger className="shrink-0 h-6 px-2 rounded-md flex items-center gap-1 text-xs font-medium text-foreground hover:bg-muted/60 transition-colors">
          <Plus size={12} aria-hidden="true" />
          Add to workflow
          <ChevronDown size={12} aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent className="w-60 p-1" align="end" initialFocus={filterRef}>
          <Input
            ref={filterRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter workflows"
            aria-label="Filter workflows"
            className="h-7 mb-1 text-xs"
          />
          <button type="button" className={`${ITEM_CLASS} font-medium`} onClick={handleAddToNewWorkflow}>
            <Plus size={12} className="shrink-0" aria-hidden="true" />
            New workflow
          </button>
          {filter.trim() !== '' && visibleSuites.length === 0 && (
            <p className="px-2 py-1 text-xs text-muted-foreground">No matches</p>
          )}
          <ul aria-label="Existing workflows" className="max-h-64 overflow-y-auto">
            {visibleSuites.map((suite) => (
              <li key={suite.id}>
                <button type="button" className={ITEM_CLASS} onClick={() => handleAddToExisting(suite)}>
                  <Workflow size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{suite.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  )
}
