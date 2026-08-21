import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronRight, GitCompare, History } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useScenarioRunList } from '@/features/scenarios/queries/useScenarioRunList'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { RunComparisonView } from '@/features/scenarios/components/RunComparisonView'
import { computeRunOutcome, countStepsWithFailedAssertions } from '@/lib/scenarioRunOutcome'
import { computeFlakyAssertions, type FlakyAssertion } from '@/lib/scenarioFlakiness'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

interface ScenarioRunHistorySectionProps {
  suiteId: string
}

/**
 * `true`/`false` once a blocking step's own assertions all/some failed; `null` when the
 * step had no assertions configured (or is itself non-blocking) — scoped to one step, so
 * a passing race-step assertion stays visible even when the run's aggregate outcome
 * collapsed to `assertions_failed`/`run_error` because an unrelated step failed.
 */
function stepPassed(step: ScenarioStepRun): boolean | null {
  if (step.blocking === false) return null
  const results = [...(step.assertionResults?.perThread.flat() ?? []), ...(step.assertionResults?.batch ?? [])]
  if (results.length === 0) return null
  return results.every((result) => result.pass)
}

/** `N/M steps passed` — only counting blocking steps that actually configured assertions. `null` if none did. */
function stepPassFraction(steps: ScenarioStepRun[]): { passed: number; total: number } | null {
  const withAssertions = steps.map(stepPassed).filter((passed): passed is boolean => passed !== null)
  if (withAssertions.length === 0) return null
  return { passed: withAssertions.filter(Boolean).length, total: withAssertions.length }
}

interface ScenarioRunHistoryRowProps {
  run: ScenarioRun
  selectable: boolean
  selected: boolean
  selectionDisabled: boolean
  onToggleSelect: () => void
}

function ScenarioRunHistoryRow({ run, selectable, selected, selectionDisabled, onToggleSelect }: ScenarioRunHistoryRowProps) {
  const [expanded, setExpanded] = useState(false)
  const fraction = stepPassFraction(run.steps)
  // Recomputed live from the persisted `steps` snapshot rather than trusting the legacy
  // `run.passed` boolean — makes the three-state distinction available for every historical
  // row regardless of when it was persisted (Phase 6.2 P1-10). A persisted run is never
  // itself the `blocked` pre-flight state (that path never reaches `persistRun`), so `false`.
  const outcome = computeRunOutcome(run.steps, false)
  const runLabel = new Date(run.created_at).toLocaleString()

  return (
    <div className="flex flex-col gap-1.5 rounded-sm bg-muted/10">
      <div className="flex items-center gap-1">
        {selectable && (
          <label className="flex items-center justify-center h-7 w-6 shrink-0 cursor-pointer">
            <Checkbox
              checked={selected}
              onCheckedChange={onToggleSelect}
              disabled={selectionDisabled}
              aria-label={`Select run from ${runLabel} for comparison`}
              className="h-3.5 w-3.5"
            />
          </label>
        )}
        <button
          type="button"
          className="h-7 px-1.5 flex items-center gap-1.5 flex-1 text-left rounded-sm hover:bg-accent hover:text-accent-foreground"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
        >
          <ChevronRight
            size={12}
            className={`shrink-0 text-muted-foreground transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
          <span className="text-[11px] font-mono text-foreground/80 flex-1 truncate">
            {runLabel}
          </span>
          <span className="text-[10px] text-muted-foreground shrink-0">
            {run.steps.length} step{run.steps.length === 1 ? '' : 's'}
          </span>
          {fraction && (
            <span
              className="text-[10px] text-muted-foreground shrink-0"
              title="Steps that configured assertions and passed all of them"
            >
              {fraction.passed}/{fraction.total} steps passed
            </span>
          )}
          <RunOutcomeBadge
            outcome={outcome}
            additionalAssertionFailureCount={countStepsWithFailedAssertions(run.steps)}
          />
        </button>
      </div>

      {expanded && (
        <div className="flex flex-col gap-3 pl-4 pb-2">
          {Object.keys(run.thread_variables).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(run.thread_variables).map(([key, value]) => (
                <span
                  key={key}
                  className="px-1.5 py-0.5 rounded-sm bg-muted/20 text-[10px] font-mono text-foreground/90"
                  title={value}
                >
                  {key}={value}
                </span>
              ))}
            </div>
          )}
          {run.steps.map((step, index) => (
            <ScenarioStepRunView key={step.stepId} step={step} index={index} />
          ))}
        </div>
      )}
    </div>
  )
}

/** One row per flaky rule — a compact pass/fail dot sequence, oldest run first, so the
 * flip pattern (not just "it's flaky") is visible at a glance. */
function FlakyAssertionRow({ flaky }: { flaky: FlakyAssertion }) {
  return (
    <div className="flex items-center gap-2 px-1.5">
      <div className="flex items-center gap-0.5 shrink-0" title={`${flaky.passHistory.filter(Boolean).length}/${flaky.passHistory.length} runs passed`}>
        {flaky.passHistory.map((passed, index) => (
          <span
            key={index}
            className={`h-1.5 w-1.5 rounded-full ${passed ? 'bg-green-500' : 'bg-red-500'}`}
          />
        ))}
      </div>
      <span className="text-[10px] font-mono text-foreground/80 truncate">
        <span className="text-muted-foreground">{flaky.stepLabel}:</span> {flaky.label}
      </span>
    </div>
  )
}

function FlakyAssertionsBanner({ runs }: { runs: ScenarioRun[] }) {
  const flaky = useMemo(() => computeFlakyAssertions(runs), [runs])
  if (flaky.length === 0) return null

  return (
    <div className="flex flex-col gap-1 rounded-sm bg-amber-500/10 ring-1 ring-amber-500/30 py-1.5">
      <span className="flex items-center gap-1 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-400 uppercase tracking-wide">
        <AlertTriangle size={11} />
        Flaky assertion{flaky.length === 1 ? '' : 's'} — inconsistent across recent runs
      </span>
      {flaky.map((f) => (
        <FlakyAssertionRow key={`${f.stepId}-${f.kind}-${f.ruleIndex}`} flaky={f} />
      ))}
    </div>
  )
}

export function ScenarioRunHistorySection({ suiteId }: ScenarioRunHistorySectionProps) {
  const { data: runs, isLoading, isError } = useScenarioRunList(suiteId)
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([])
  const [compareOpen, setCompareOpen] = useState(false)

  function toggleSelect(runId: string) {
    setSelectedRunIds((current) => {
      if (current.includes(runId)) return current.filter((id) => id !== runId)
      if (current.length >= 2) return current
      return [...current, runId]
    })
  }

  const runA = runs?.find((r) => r.id === selectedRunIds[0])
  const runB = runs?.find((r) => r.id === selectedRunIds[1])
  const canCompare = selectedRunIds.length === 2

  return (
    <div className="flex flex-col gap-1.5 pt-2 border-t border-border/50">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          <History size={11} />
          History
        </span>
        {canCompare && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-6 px-2 text-[10px]"
            onClick={() => setCompareOpen(true)}
          >
            <GitCompare size={11} className="mr-1" />
            Compare selected
          </Button>
        )}
      </div>

      {isLoading && (
        <>
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
        </>
      )}

      {isError && <p className="px-1.5 py-1 text-xs text-muted-foreground">Failed to load run history.</p>}

      {!isLoading && !isError && runs?.length === 0 && (
        <p className="px-1.5 py-1 text-xs text-muted-foreground">No past runs recorded yet.</p>
      )}

      {!isLoading && !isError && runs && runs.length > 0 && (
        <>
          <FlakyAssertionsBanner runs={runs} />
          <div className="flex flex-col gap-1">
            {runs.map((run) => (
              <ScenarioRunHistoryRow
                key={run.id}
                run={run}
                selectable={runs.length > 1}
                selected={selectedRunIds.includes(run.id)}
                selectionDisabled={!selectedRunIds.includes(run.id) && selectedRunIds.length >= 2}
                onToggleSelect={() => toggleSelect(run.id)}
              />
            ))}
          </div>
        </>
      )}

      {runA && runB && (
        <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
          <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto" maximizable>
            <DialogHeader>
              <DialogTitle className="text-sm font-medium font-mono">Compare runs</DialogTitle>
            </DialogHeader>
            <RunComparisonView runA={runA} runB={runB} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
