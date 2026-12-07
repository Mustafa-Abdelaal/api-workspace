import { useUIStore } from '@/lib/store'
import { useScenarioRunStore } from '@/stores/scenarioRunStore'
import { computeRunOutcome } from '@/lib/scenarioRunOutcome'
import type { ScenarioStepRun } from '@/types/scenario'

/**
 * The effect a just-finished run plays at its verdict bar, or `null` for silence. A stopped run
 * (any status-0 thread), a run error (a stopped run's pending steps land here), and a blocked run
 * (never reaches `done`) play nothing. A run with no assertions counts as a pass only when every
 * blocking thread got a 2xx, and cracks when one got a non-2xx answer.
 */
export function finishEffect(steps: ScenarioStepRun[]): 'run-pass' | 'run-fail' | null {
  if (steps.some((step) => step.threads.some((thread) => thread.responseStatus === 0))) return null
  const outcome = computeRunOutcome(steps, false)
  if (outcome === 'run_error') return null
  if (outcome === 'passed') return 'run-pass'
  if (outcome === 'assertions_failed') return 'run-fail'
  // `no_assertions`: a pass unless a blocking step's thread got a non-2xx answer.
  const blockingError = steps.some(
    (step) => step.blocking !== false && step.threads.some((thread) => thread.status === 'error'),
  )
  return blockingError ? 'run-fail' : 'run-pass'
}

/**
 * Counts a Workflow's just-finished run into its Green streak: a pass adds one, a fail resets it to
 * zero. A stopped run or a run error (`finishEffect` returns `null`) leaves the streak as it was.
 * Called by the run hook right after `finishRun`, because that async runner outlives the Run view,
 * so a run that finishes with the view closed still counts.
 */
export function countGreenStreak(suiteId: string): void {
  const run = useScenarioRunStore.getState().runs[suiteId]
  if (!run || run.status !== 'done') return
  const effect = finishEffect(run.steps)
  if (!effect) return
  const { greenStreaks, setGreenStreak } = useUIStore.getState()
  const streak = greenStreaks[suiteId] ?? 0
  if (effect === 'run-pass') setGreenStreak(suiteId, streak + 1)
  else if (streak >= 1) setGreenStreak(suiteId, 0)
}
