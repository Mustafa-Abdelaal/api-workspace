import { useState } from 'react'
import { ChevronRight, CheckCircle2, XCircle, History } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useScenarioRunList } from '@/features/scenarios/queries/useScenarioRunList'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

interface ScenarioRunHistorySectionProps {
  suiteId: string
}

/**
 * `true`/`false` once a step's own assertions all/some failed; `null` when the step
 * had no assertions configured — mirrors `overallPassed()` in `useRunScenarioSuite.ts`
 * but scoped to one step, so a passing race-step assertion stays visible even when the
 * run's aggregate `passed` collapsed to `false` because an unrelated setup step failed.
 */
function stepPassed(step: ScenarioStepRun): boolean | null {
  const results = [...(step.assertionResults?.perThread.flat() ?? []), ...(step.assertionResults?.batch ?? [])]
  if (results.length === 0) return null
  return results.every((result) => result.pass)
}

/** `N/M steps passed` — only counting steps that actually configured assertions. `null` if none did. */
function stepPassFraction(steps: ScenarioStepRun[]): { passed: number; total: number } | null {
  const withAssertions = steps.map(stepPassed).filter((passed): passed is boolean => passed !== null)
  if (withAssertions.length === 0) return null
  return { passed: withAssertions.filter(Boolean).length, total: withAssertions.length }
}

function PassedBadge({ passed }: { passed: boolean | null }) {
  if (passed === null) {
    return <span className="text-[10px] text-muted-foreground/60">no assertions</span>
  }
  return passed ? (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-green-600 dark:text-green-400">
      <CheckCircle2 size={11} className="shrink-0" />
      passed
    </span>
  ) : (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-red-600 dark:text-red-400">
      <XCircle size={11} className="shrink-0" />
      failed
    </span>
  )
}

function ScenarioRunHistoryRow({ run }: { run: ScenarioRun }) {
  const [expanded, setExpanded] = useState(false)
  const fraction = stepPassFraction(run.steps)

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
        <span className="text-[10px] text-muted-foreground/60 shrink-0">
          {run.steps.length} step{run.steps.length === 1 ? '' : 's'}
        </span>
        {fraction && (
          <span
            className="text-[10px] text-muted-foreground/60 shrink-0"
            title="Steps that configured assertions and passed all of them"
          >
            {fraction.passed}/{fraction.total} steps passed
          </span>
        )}
        <PassedBadge passed={run.passed} />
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
        <p className="px-1.5 py-1 text-xs text-muted-foreground/60">No past runs recorded yet.</p>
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
