import type { ScenarioStepRun } from '@/types/scenario'

/**
 * The one shared computation behind every Scenario Suite run/history status badge —
 * consumed by `useRunScenarioSuite` (persisting a run), `ScenarioRunView` (the
 * live tab), and `ScenarioRunHistorySection` (recomputed from a persisted run's
 * `steps` snapshot). Replaces two independent copies of the same "flatten assertion
 * results, check every(pass)" logic that used to live in each of those files.
 *
 * `run_error` takes priority over `assertions_failed` — a dispatch failure means
 * assertions never got a real response to evaluate, which is a different, more urgent
 * signal than "the API responded but the contract was violated" (Phase 6.2 P1-10).
 */
export type ScenarioRunOutcome = 'passed' | 'assertions_failed' | 'run_error' | 'no_assertions'

export function computeRunOutcome(steps: ScenarioStepRun[], blocked: boolean): ScenarioRunOutcome {
  if (blocked) return 'run_error'

  // A thread still pending or running in a finished run means the run was stopped before it
  // got there; whatever else passed, the run did not complete.
  if (steps.some((step) => step.threads.some((t) => t.status === 'pending' || t.status === 'running'))) {
    return 'run_error'
  }

  // Non-blocking steps (Phase 6.2 P1-11) are excluded from the aggregate outcome
  // entirely — a step marked "allowed to fail" can't drag the run into run_error or
  // assertions_failed on its own.
  const blockingSteps = steps.filter((step) => step.blocking !== false)

  // `responseStatus === 0` is `dispatch()`'s own signal for a genuine network/dispatch
  // failure (it never throws) — distinct from any real HTTP status, even a 4xx/5xx an
  // assertion may legitimately expect.
  const hasDispatchFailure = blockingSteps.some((step) => step.threads.some((t) => t.responseStatus === 0))
  if (hasDispatchFailure) return 'run_error'

  const results = blockingSteps.flatMap((step) => [
    ...(step.assertionResults?.perThread.flat() ?? []),
    ...(step.assertionResults?.batch ?? []),
  ])
  if (results.length === 0) return 'no_assertions'
  return results.every((result) => result.pass) ? 'passed' : 'assertions_failed'
}

/**
 * Additive to `computeRunOutcome`, not a replacement — that function must keep picking
 * one primary outcome (`run_error` still wins the headline badge/color/legacy `passed`
 * boolean), but a run can genuinely be both "a step errored before it could dispatch"
 * AND "a different step's assertions failed on a real response." The primary outcome
 * alone silently drops whichever finding didn't win — this reports the second one so
 * the badge can surface it too, instead of a real "409 x49 expected, got 45" catch
 * being hidden behind an unrelated step's dispatch failure (Phase 6.2 impeccable
 * critique: "the taxonomy is exclusive where it should be additive").
 */
export function countStepsWithFailedAssertions(steps: ScenarioStepRun[]): number {
  const blockingSteps = steps.filter((step) => step.blocking !== false)
  return blockingSteps.filter((step) => {
    const results = [
      ...(step.assertionResults?.perThread.flat() ?? []),
      ...(step.assertionResults?.batch ?? []),
    ]
    return results.length > 0 && results.some((result) => !result.pass)
  }).length
}

/**
 * Backward-compatible view for the still-persisted `passed: boolean | null` field
 * (`ScenarioRun.passed`/`CreateScenarioRunPayload.passed`) — preserves its exact
 * pre-existing boolean/null semantics so the wire contract stays additive-only.
 */
export function outcomeToLegacyPassed(outcome: ScenarioRunOutcome): boolean | null {
  if (outcome === 'no_assertions') return null
  return outcome === 'passed'
}
