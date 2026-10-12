import type { AssertionResult, ScenarioRun, ScenarioStepRun } from '@/types/scenario'

export interface FlakyAssertion {
  stepId: string
  stepLabel: string
  kind: 'perThread' | 'batch'
  ruleIndex: number
  /** The label of the most recent *failing* result for this rule — display only, so the banner
   * quotes what went wrong rather than a passing "— got 200". Not used for identity, since
   * every generated label embeds the observed value (e.g. "— got 0") and therefore differs
   * run to run even when the rule's pass/fail outcome never changes. */
  label: string
  /** One entry per run that configured this rule, oldest first. */
  passHistory: boolean[]
}

function stepFromRun(run: ScenarioRun, stepId: string): ScenarioStepRun | undefined {
  return run.steps.find((s) => s.stepId === stepId)
}

function maxRuleCount(runs: ScenarioRun[], stepId: string, kind: 'perThread' | 'batch'): number {
  let max = 0
  for (const run of runs) {
    const step = stepFromRun(run, stepId)
    const count = kind === 'perThread' ? step?.assertionResults?.perThread[0]?.length ?? 0 : step?.assertionResults?.batch.length ?? 0
    if (count > max) max = count
  }
  return max
}

/**
 * Flags an assertion rule — identified by its step plus its position in that step's own
 * `perThread`/`batch` rule list, stable across runs as long as the suite's step/assertion
 * config hasn't changed — whose pass/fail outcome is not the same across every run in the
 * given history (§20/§24 "flaky-assertion surfacing"). A rule that only ever appears in one
 * run, or that has always passed or always failed, is not flaky.
 *
 * Pure function over already-persisted `ScenarioRun.steps[].assertionResults` — the same
 * zero-backend-change precedent as the Contract Health view and Run Comparison.
 */
export function computeFlakyAssertions(runs: ScenarioRun[]): FlakyAssertion[] {
  if (runs.length < 2) return []
  const orderedRuns = [...runs].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

  const stepIds: string[] = []
  const stepLabels = new Map<string, string>()
  for (const run of orderedRuns) {
    for (const step of run.steps) {
      if (!stepLabels.has(step.stepId)) {
        stepIds.push(step.stepId)
        stepLabels.set(step.stepId, step.label)
      }
    }
  }

  const flaky: FlakyAssertion[] = []

  for (const stepId of stepIds) {
    const stepLabel = stepLabels.get(stepId) ?? stepId

    for (const kind of ['perThread', 'batch'] as const) {
      const ruleCount = maxRuleCount(orderedRuns, stepId, kind)
      for (let ruleIndex = 0; ruleIndex < ruleCount; ruleIndex++) {
        const passHistory: boolean[] = []
        let label = ''
        for (const run of orderedRuns) {
          const results = stepFromRun(run, stepId)?.assertionResults
          if (!results) continue

          if (kind === 'perThread') {
            const perThreadResults = results.perThread
              .map((threadResults) => threadResults[ruleIndex])
              .filter((r): r is AssertionResult => r !== undefined)
            if (perThreadResults.length === 0) continue
            passHistory.push(perThreadResults.every((r) => r.pass))
            const failing = perThreadResults.filter((r) => !r.pass)
            if (failing.length > 0) label = failing[failing.length - 1].label
          } else {
            const result = results.batch[ruleIndex]
            if (!result) continue
            passHistory.push(result.pass)
            if (!result.pass) label = result.label
          }
        }

        if (passHistory.length >= 2 && new Set(passHistory).size > 1) {
          flaky.push({ stepId, stepLabel, kind, ruleIndex, label, passHistory })
        }
      }
    }
  }

  return flaky
}
