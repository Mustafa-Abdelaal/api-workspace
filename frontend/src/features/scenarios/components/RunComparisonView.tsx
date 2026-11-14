import { AlertTriangle, Check, X } from 'lucide-react'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { runEnvironmentLabel } from '@/lib/scenarioFlakiness'
import { summarizeRules, statusDistribution, realStepOutcome } from '@/lib/scenarioRunComparison'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

interface RunComparisonViewProps {
  runA: ScenarioRun
  runB: ScenarioRun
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
  const outcome = realStepOutcome(step)
  const avgMs = averageDurationMs(step)
  const dist = statusDistribution(step)
  return (
    <div className="flex items-center gap-1.5">
      <RunOutcomeBadge outcome={outcome} />
      {step.blocking === false && (
        <span className="text-[10px] text-muted-foreground">allowed to fail</span>
      )}
      <span className="text-[10px] text-muted-foreground font-mono">
        {step.threads.length} thread{step.threads.length === 1 ? '' : 's'}
        {dist !== null && ` · ${dist}`}
        {avgMs !== null && ` · avg ${avgMs.toFixed(0)}ms`}
      </span>
    </div>
  )
}

/**
 * Read-only diff between two persisted Scenario Suite runs — highlights what *changed*
 * (a step's outcome flipping, a rule that used to pass and now fails) rather than
 * rendering both runs' full detail twice (§21 Feature Opportunity Matrix, "run-to-run
 * comparison"). Steps are matched by `stepId`, not array position, so a suite edited
 * between the two runs (steps added/removed) degrades to "not present in this run"
 * instead of misaligning or crashing.
 */
export function RunComparisonView({ runA, runB }: RunComparisonViewProps) {
  const [earlier, later] =
    new Date(runA.created_at).getTime() <= new Date(runB.created_at).getTime() ? [runA, runB] : [runB, runA]
  const stepIds = orderedStepIds(earlier, later)
  const environmentsDiffer = (earlier.environment_name ?? null) !== (later.environment_name ?? null)

  return (
    <div className="flex flex-col gap-3">
      {/* Each run says where it ran (ADR 037 §6.2); any two runs can still be compared. */}
      <div className="grid grid-cols-2 gap-3">
        {[earlier, later].map((run, index) => (
          <div key={index} className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              {index === 0 ? 'Earlier' : 'Later'}
            </span>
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
          const stepA = earlier.steps.find((s) => s.stepId === stepId)
          const stepB = later.steps.find((s) => s.stepId === stepId)
          const label = stepA?.label ?? stepB?.label ?? stepId
          const outcomeA = stepA ? realStepOutcome(stepA) : null
          const outcomeB = stepB ? realStepOutcome(stepB) : null
          const stepDiffers = outcomeA !== outcomeB

          const rulesA = summarizeRules(stepA)
          const rulesB = summarizeRules(stepB)
          const maxPerThread = Math.max(
            rulesA.filter((r) => r.kind === 'perThread').length,
            rulesB.filter((r) => r.kind === 'perThread').length,
          )
          const maxBatch = Math.max(
            rulesA.filter((r) => r.kind === 'batch').length,
            rulesB.filter((r) => r.kind === 'batch').length,
          )
          const keys: { kind: 'perThread' | 'batch'; index: number }[] = []
          for (let i = 0; i < maxPerThread; i++) keys.push({ kind: 'perThread', index: i })
          for (let i = 0; i < maxBatch; i++) keys.push({ kind: 'batch', index: i })

          const findRule = (rules: ReturnType<typeof summarizeRules>, kind: 'perThread' | 'batch', index: number) =>
            rules.find((r) => r.kind === kind && r.index === index)

          const failingKeys = keys.filter((key) => {
            const a = findRule(rulesA, key.kind, key.index)
            const b = findRule(rulesB, key.kind, key.index)
            return (a !== undefined && a.passed < a.total) || (b !== undefined && b.passed < b.total)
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
              {failingKeys.length > 0 && (
                <div className="flex flex-col gap-0.5 pl-0.5">
                  {failingKeys.map((key) => {
                    const a = findRule(rulesA, key.kind, key.index)
                    const b = findRule(rulesB, key.kind, key.index)
                    return (
                      <div key={`${key.kind}-${key.index}`} className="grid grid-cols-2 gap-3">
                        {[a, b].map((rule, idx) => (
                          <div key={idx} className="flex items-center gap-1 text-[10px] font-mono">
                            {rule === undefined ? (
                              <span className="text-muted-foreground">—</span>
                            ) : rule.passed === rule.total ? (
                              <>
                                <Check size={10} className="shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" />
                                <span className="sr-only">passed</span>
                                <span className="text-green-700 dark:text-green-400">{rule.passed}/{rule.total}</span>
                              </>
                            ) : (
                              <>
                                <X size={10} className="shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
                                <span className="text-red-700 dark:text-red-400">{rule.passed}/{rule.total}</span>
                                {rule.failingLabel !== null && (
                                  <span className="truncate text-red-700 dark:text-red-400" title={rule.failingLabel}>
                                    {rule.failingLabel}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}