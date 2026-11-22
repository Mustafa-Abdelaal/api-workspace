import type { AssertionResult, ScenarioRun, ScenarioStepRun } from '@/types/scenario'

export interface FlakyAssertion {
  /** The environment whose runs flip (ADR 037 §6.2): runs are only compared with runs from the same
   *  environment, so local, staging and prod never mix. `null` for runs that recorded none. */
  environmentName: string | null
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

/** A rule is only called flaky once it has been judged in this many runs: one flip across two runs is
 *  as likely a real change as noise (UX-workflow-flaky-banner). */
export const MIN_RUNS_FOR_FLAKY = 3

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

/** How History, Compare and the flaky banner name the environment a run used (ADR 037 §6.2). */
export function runEnvironmentLabel(run: Pick<ScenarioRun, 'environment_name'>): string {
  return run.environment_name ?? 'No environment recorded'
}

/**
 * Flaky rules per environment (ADR 037 §6.2): the runs are grouped by the environment they ran in,
 * in the order each environment first appears, and each group is checked on its own, so a rule that
 * passes on staging and fails on local is not called flaky.
 */
export function computeFlakyAssertions(runs: ScenarioRun[]): FlakyAssertion[] {
  const groups = new Map<string | null, ScenarioRun[]>()
  for (const run of runs) {
    const name = run.environment_name ?? null
    groups.set(name, [...(groups.get(name) ?? []), run])
  }
  return [...groups.entries()].flatMap(([environmentName, group]) =>
    computeFlakyAssertionsInOneEnvironment(group).map((flaky) => ({ ...flaky, environmentName })),
  )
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
function computeFlakyAssertionsInOneEnvironment(runs: ScenarioRun[]): Omit<FlakyAssertion, 'environmentName'>[] {
  if (runs.length < MIN_RUNS_FOR_FLAKY) return []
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

  const flaky: Omit<FlakyAssertion, 'environmentName'>[] = []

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

        if (passHistory.length >= MIN_RUNS_FOR_FLAKY && new Set(passHistory).size > 1) {
          flaky.push({ stepId, stepLabel, kind, ruleIndex, label, passHistory })
        }
      }
    }
  }

  return flaky
}
