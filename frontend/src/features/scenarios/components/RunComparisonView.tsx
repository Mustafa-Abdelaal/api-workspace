import { AlertTriangle } from 'lucide-react'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { computeRunOutcome } from '@/lib/scenarioRunOutcome'
import { runEnvironmentLabel } from '@/lib/scenarioFlakiness'
import type { AssertionResult, ScenarioRun, ScenarioStepRun } from '@/types/scenario'

interface RunComparisonViewProps {
  runA: ScenarioRun
  runB: ScenarioRun
}

function stepAssertionEntries(step: ScenarioStepRun | undefined): AssertionResult[] {
  if (!step) return []
  return [...(step.assertionResults?.perThread.flat() ?? []), ...(step.assertionResults?.batch ?? [])]
}

function averageDurationMs(step: ScenarioStepRun | undefined): number | null {
  if (!step) return null
  const durations = step.threads.map((t) => t.durationMs).filter((d): d is number => d !== null)
  if (durations.length === 0) return null
  return durations.reduce((sum, d) => sum + d, 0) / durations.length
}

/** Union of both runs' step ids, in the order first encountered — covers the case where the
 * suite was edited between runs and the two step lists don't match 1:1. */
function orderedStepIds(runA: ScenarioRun, runB: ScenarioRun): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const step of [...runA.steps, ...runB.steps]) {
    if (!seen.has(step.stepId)) {
      seen.add(step.stepId)
      ids.push(step.stepId)
    }
  }
  return ids
}

function StepColumn({ step }: { step: ScenarioStepRun | undefined }) {
  if (!step) {
    return <span className="text-[10px] text-muted-foreground italic">step not present in this run</span>
  }
  const outcome = computeRunOutcome([step], false)
  const avgMs = averageDurationMs(step)
  return (
    <div className="flex items-center gap-1.5">
      <RunOutcomeBadge outcome={outcome} />
      <span className="text-[10px] text-muted-foreground font-mono">
        {step.threads.length} thread{step.threads.length === 1 ? '' : 's'}
        {avgMs !== null && ` · avg ${avgMs.toFixed(0)}ms`}
      </span>
    </div>
  )
}

/**
 * Read-only diff between two persisted Scenario Suite runs — highlights what *changed*
 * (a step's outcome flipping, an assertion that used to pass and now fails) rather than
 * rendering both runs' full detail twice (§21 Feature Opportunity Matrix, "run-to-run
 * comparison"). Steps are matched by `stepId`, not array position, so a suite edited
 * between the two runs (steps added/removed) degrades to "not present in this run"
 * instead of misaligning or crashing.
 */
export function RunComparisonView({ runA, runB }: RunComparisonViewProps) {
  const stepIds = orderedStepIds(runA, runB)
  const environmentsDiffer = (runA.environment_name ?? null) !== (runB.environment_name ?? null)

  return (
    <div className="flex flex-col gap-3">
      {/* Each run says where it ran (ADR 037 §6.2); any two runs can still be compared. */}
      <div className="grid grid-cols-2 gap-3">
        {[runA, runB].map((run, index) => (
          <div key={index} className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              {new Date(run.created_at).toLocaleString()}
            </span>
            <span className="text-[10px] text-foreground/80 truncate">
              {runEnvironmentLabel(run)}
              {run.created_by_name && <span className="text-muted-foreground"> · {run.created_by_name}</span>}
            </span>
          </div>
        ))}
      </div>
      {environmentsDiffer && (
        <p className="flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400">
          <AlertTriangle size={10} className="shrink-0" aria-hidden="true" />
          These runs used different environments, so a difference may come from the environment.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        {stepIds.map((stepId) => {
          const stepA = runA.steps.find((s) => s.stepId === stepId)
          const stepB = runB.steps.find((s) => s.stepId === stepId)
          const label = stepA?.label ?? stepB?.label ?? stepId
          const outcomeA = stepA ? computeRunOutcome([stepA], false) : null
          const outcomeB = stepB ? computeRunOutcome([stepB], false) : null
          const stepDiffers = outcomeA !== outcomeB

          const entriesA = stepAssertionEntries(stepA)
          const entriesB = stepAssertionEntries(stepB)
          const assertionLabels = Array.from(new Set([...entriesA.map((e) => e.label), ...entriesB.map((e) => e.label)]))
          const changedAssertions = assertionLabels.filter((assertionLabel) => {
            const passA = entriesA.find((e) => e.label === assertionLabel)?.pass
            const passB = entriesB.find((e) => e.label === assertionLabel)?.pass
            return passA !== undefined && passB !== undefined && passA !== passB
          })

          return (
            <div
              key={stepId}
              className={`flex flex-col gap-1.5 rounded-sm px-2 py-1.5 ${
                stepDiffers ? 'bg-amber-500/10 ring-1 ring-amber-500/30' : 'bg-muted/10'
              }`}
            >
              <span className="text-xs font-mono text-foreground/90 flex items-center gap-1.5">
                {label}
                {stepDiffers && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                    <AlertTriangle size={10} className="shrink-0" />
                    outcome differs
                  </span>
                )}
              </span>
              <div className="grid grid-cols-2 gap-3">
                <StepColumn step={stepA} />
                <StepColumn step={stepB} />
              </div>
              {changedAssertions.length > 0 && (
                <div className="flex flex-col gap-0.5 pl-0.5">
                  {changedAssertions.map((assertionLabel) => (
                    <span key={assertionLabel} className="text-[10px] font-mono text-amber-700 dark:text-amber-400">
                      {assertionLabel}: {entriesA.find((e) => e.label === assertionLabel)?.pass ? 'passed' : 'failed'} →{' '}
                      {entriesB.find((e) => e.label === assertionLabel)?.pass ? 'passed' : 'failed'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
