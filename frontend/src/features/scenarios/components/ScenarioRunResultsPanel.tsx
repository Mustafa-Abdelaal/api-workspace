import { useEffect, useRef } from 'react'
import { Play, RotateCcw, AlertTriangle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/lib/store'
import { useRunScenarioSuite } from '@/hooks/useRunScenarioSuite'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { ScenarioRunHistorySection } from '@/features/scenarios/components/ScenarioRunHistorySection'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { computeRunOutcome, countStepsWithFailedAssertions } from '@/lib/scenarioRunOutcome'
import type { ScenarioSuite } from '@/types/scenario'

interface ScenarioRunResultsPanelProps {
  suite: ScenarioSuite
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Distinct number set by the Ctrl/Cmd+Shift+R "run active suite" shortcut — fires `execute()`
   * once per distinct value (so a repeated shortcut press re-runs), undefined when opened by a
   * manual row click (no auto-run).
   */
  autoRunSignal?: number
}

export function ScenarioRunResultsPanel({ suite, open, onOpenChange, autoRunSignal }: ScenarioRunResultsPanelProps) {
  const { execute, executeFailedSteps, hasExtractRules, reset, run, isRunning, unresolvedVariables } =
    useRunScenarioSuite(suite)
  const focusVariablesPanelOnKey = useUIStore((s) => s.focusVariablesPanelOnKey)

  // Closes this dialog before opening the Variables panel — the panel is a workspace-level
  // aside, not a dialog, so it would render behind this modal's own overlay otherwise
  // (Phase 6.2 impeccable critique: "Run blocked — 1 unresolved variable: project_id. Why
  // can't project_id be clicked?").
  function handleFocusVariable(key: string) {
    onOpenChange(false)
    // The suite's *own* project, not whatever the sidebar happens to have selected right
    // now — same P0-6 reasoning as the governing-environment label below (found live
    // during an /impeccable polish pass: the two can genuinely differ, and without this
    // the panel opened on the wrong project's Project tab with zero environments to fix).
    focusVariablesPanelOnKey(key, suite.project_id)
  }
  // Same suite-project-scoped resolution useRunScenarioSuite itself uses (Phase 6.2 P0-6) —
  // shown here so a click on Run is never the first place this suite's governing environment
  // becomes visible.
  const { environment: governingEnvironment } = useGoverningEnvironment(suite.project_id)

  const overriddenSteps = suite.steps
    .map((step, index) => ({ step, index }))
    .filter(({ step }) => step.thread_count !== null || step.delay_ms !== null)

  const lastAutoRunSignalRef = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (autoRunSignal === undefined || autoRunSignal === lastAutoRunSignalRef.current) return
    lastAutoRunSignalRef.current = autoRunSignal
    void execute()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- execute intentionally excluded: only autoRunSignal should re-trigger a run
  }, [autoRunSignal])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto" maximizable defaultMaximized>
        <DialogHeader>
          <DialogTitle className="text-sm font-medium font-mono flex items-center gap-1.5 flex-wrap">
            <span>{suite.name}</span>
            <span className="text-xs font-normal text-muted-foreground">
              · Environment: {governingEnvironment ? governingEnvironment.name : 'No environment active'}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground flex items-center gap-1.5">
              {suite.steps.length} step{suite.steps.length === 1 ? '' : 's'} · {suite.thread_count} thread
              {suite.thread_count === 1 ? '' : 's'} · {suite.delay_ms}ms delay
              {run?.status === 'done' && (
                <RunOutcomeBadge
                  outcome={computeRunOutcome(run.steps, false)}
                  additionalAssertionFailureCount={countStepsWithFailedAssertions(run.steps)}
                />
              )}
            </span>
            <div className="flex items-center gap-2">
              {(run?.status === 'done' || run?.status === 'blocked') && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={reset}>
                  <RotateCcw size={12} className="mr-1" />
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                className="h-7 px-3 text-xs"
                onClick={() => void execute()}
                disabled={isRunning || suite.steps.length === 0}
              >
                <Play size={11} className="mr-1" />
                {isRunning ? 'Running…' : 'Run'}
              </Button>
            </div>
          </div>

          {overriddenSteps.length > 0 && (
            <div className="flex flex-col gap-0.5">
              {overriddenSteps.map(({ step, index }) => (
                <span key={step.id} className="text-[10px] text-muted-foreground font-mono">
                  {index + 1}. {step.label}: {step.thread_count ?? suite.thread_count} thread
                  {(step.thread_count ?? suite.thread_count) === 1 ? '' : 's'} ·{' '}
                  {step.delay_ms ?? suite.delay_ms}ms delay
                </span>
              ))}
            </div>
          )}

          {(!run || (run.status === 'blocked' && unresolvedVariables.length === 0)) && (
            <p className="text-xs text-muted-foreground">
              Click Run to fire this workflow's steps in order.
            </p>
          )}

          {run?.status === 'blocked' && unresolvedVariables.length > 0 && (
            <div className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />
              <p className="text-xs text-red-700 dark:text-red-400">
                Run blocked — {unresolvedVariables.length} unresolved variable
                {unresolvedVariables.length === 1 ? '' : 's'}:{' '}
                {unresolvedVariables.map((key, i) => (
                  <span key={key}>
                    {i > 0 && ', '}
                    <button
                      type="button"
                      className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
                      onClick={() => handleFocusVariable(key)}
                      title={`Open the Variables panel to define ${key}`}
                    >
                      {key}
                    </button>
                  </span>
                ))}
                . Select an environment that defines{' '}
                {unresolvedVariables.length === 1 ? 'it' : 'them'}, or run a setup step
                first. No requests were sent.
              </p>
            </div>
          )}

          {run && run.status !== 'blocked' && Object.keys(run.threadVariables).length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Shared Thread Variables
              </span>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(run.threadVariables).map(([key, value]) => (
                  <span
                    key={key}
                    className="px-1.5 py-0.5 rounded-sm bg-muted/20 text-[10px] font-mono text-foreground/90"
                    title={value}
                  >
                    {key}={value}
                  </span>
                ))}
              </div>
            </div>
          )}

          {run && run.status !== 'blocked' && (
            <div className="flex flex-col gap-3">
              {run.steps.map((step, index) => (
                <ScenarioStepRunView key={step.stepId} step={step} index={index} />
              ))}
            </div>
          )}

          <ScenarioRunHistorySection
            suiteId={suite.id}
            canReRunFailedSteps={!hasExtractRules}
            isRunning={isRunning}
            onReRunFailedSteps={(stepIds) => void executeFailedSteps(stepIds)}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
