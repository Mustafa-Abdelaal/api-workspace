import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import type { ScenarioRunOutcome } from '@/lib/scenarioRunOutcome'

interface RunOutcomeBadgeProps {
  outcome: ScenarioRunOutcome
}

/**
 * The one shared badge for a Scenario Suite run's outcome — used by both the live
 * `ScenarioRunResultsPanel` dialog and `ScenarioRunHistorySection`'s list rows, so the
 * two surfaces can never render a run's status differently (Phase 6.2 P1-10).
 */
export function RunOutcomeBadge({ outcome }: RunOutcomeBadgeProps) {
  if (outcome === 'no_assertions') {
    return <span className="text-[10px] text-muted-foreground/60">no assertions</span>
  }
  if (outcome === 'run_error') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600 dark:text-amber-400">
        <AlertTriangle size={11} className="shrink-0" />
        run error
      </span>
    )
  }
  return outcome === 'passed' ? (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-green-600 dark:text-green-400">
      <CheckCircle2 size={11} className="shrink-0" />
      passed
    </span>
  ) : (
    <span className="inline-flex items-center gap-0.5 text-[10px] text-red-600 dark:text-red-400">
      <XCircle size={11} className="shrink-0" />
      assertions failed
    </span>
  )
}
