import { useState } from 'react'
import { ChevronRight, History } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useScenarioRunList } from '@/features/scenarios/queries/useScenarioRunList'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { computeRunOutcome, countStepsWithFailedAssertions } from '@/lib/scenarioRunOutcome'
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

function ScenarioRunHistoryRow({ run }: { run: ScenarioRun }) {
  const [expanded, setExpanded] = useState(false)
  const fraction = stepPassFraction(run.steps)
  // Recomputed live from the persisted `steps` snapshot rather than trusting the legacy
  // `run.passed` boolean — makes the three-state distinction available for every historical
  // row regardless of when it was persisted (Phase 6.2 P1-10). A persisted run is never
  // itself the `blocked` pre-flight state (that path never reaches `persistRun`), so `false`.
  const outcome = computeRunOutcome(run.steps, false)

  return (
    <div className="flex flex-col gap-1.5 rounded-sm bg-muted/10">
      <button
        type="button"
        className="h-7 px-1.5 flex items-center gap-1.5 w-full text-left rounded-sm hover:bg-accent hover:text-accent-foreground"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <ChevronRight
          size={12}
          className={`shrink-0 text-muted-foreground transition-transform ${expanded ? 'rotate-90' : ''}`}
        />
        <span className="text-[11px] font-mono text-foreground/80 flex-1 truncate">
          {new Date(run.created_at).toLocaleString()}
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

export function ScenarioRunHistorySection({ suiteId }: ScenarioRunHistorySectionProps) {
  const { data: runs, isLoading, isError } = useScenarioRunList(suiteId)

  return (
    <div className="flex flex-col gap-1.5 pt-2 border-t border-border/50">
      <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
        <History size={11} />
        History
      </span>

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
        <div className="flex flex-col gap-1">
          {runs.map((run) => (
            <ScenarioRunHistoryRow key={run.id} run={run} />
          ))}
        </div>
      )}
    </div>
  )
}
