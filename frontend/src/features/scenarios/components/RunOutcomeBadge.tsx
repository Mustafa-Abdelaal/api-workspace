import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import type { ScenarioRunOutcome } from '@/lib/scenarioRunOutcome'

interface RunOutcomeBadgeProps {
  outcome: ScenarioRunOutcome
  /** Steps whose assertions genuinely failed, independent of `outcome` — a run can be
   * both `run_error` (one step never dispatched) and have failing assertions elsewhere.
   * Only rendered as an annotation when `outcome === 'run_error'`; the `passed`/
   * `assertions_failed` outcomes already surface this via `outcome` itself. */
  additionalAssertionFailureCount?: number
}

/**
 * The one shared badge for a Scenario Suite run's outcome — used by both the live
 * `ScenarioRunResultsPanel` dialog and `ScenarioRunHistorySection`'s list rows, so the
 * two surfaces can never render a run's status differently (Phase 6.2 P1-10).
 */
export function RunOutcomeBadge({ outcome, additionalAssertionFailureCount = 0 }: RunOutcomeBadgeProps) {
  if (outcome === 'no_assertions') {
    return <span className="text-[10px] text-muted-foreground">no assertions</span>
  }
  if (outcome === 'run_error') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700 dark:text-amber-400">
        <AlertTriangle size={11} className="shrink-0" />
        run error
        {additionalAssertionFailureCount > 0 && (
          <> · {additionalAssertionFailureCount} step{additionalAssertionFailureCount === 1 ? '' : 's'} assertions also failed</>
        )}
      </span>
    )
  }
  return outcome === 'passed' ? (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-green-700 dark:text-green-400">
      <CheckCircle2 size={11} className="shrink-0" />
      passed
    </span>
  ) : (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-red-700 dark:text-red-400">
      <XCircle size={11} className="shrink-0" />
      assertions failed
    </span>
  )
}
