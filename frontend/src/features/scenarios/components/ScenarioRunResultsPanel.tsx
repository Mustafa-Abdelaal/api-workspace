import { useEffect, useRef } from 'react'
import { Play, RotateCcw, AlertTriangle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useRunScenarioSuite } from '@/hooks/useRunScenarioSuite'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { ScenarioRunHistorySection } from '@/features/scenarios/components/ScenarioRunHistorySection'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { computeRunOutcome } from '@/lib/scenarioRunOutcome'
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
  const { execute, reset, run, isRunning } = useRunScenarioSuite(suite)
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
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto" maximizable>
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
              {run?.status === 'done' && <RunOutcomeBadge outcome={computeRunOutcome(run.steps, false)} />}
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

          {!run && (
            <p className="text-xs text-muted-foreground/60">
              No runs yet. Click Run to fire this workflow's steps in order.
            </p>
          )}

          {run?.status === 'blocked' && (
            <div className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-destructive" />
              <p className="text-xs text-destructive">
                Run blocked — {run.unresolvedVariables?.length ?? 0} unresolved variable
                {(run.unresolvedVariables?.length ?? 0) === 1 ? '' : 's'}:{' '}
                <span className="font-mono">{run.unresolvedVariables?.join(', ')}</span>. Select an environment
                that defines {(run.unresolvedVariables?.length ?? 0) === 1 ? 'it' : 'them'}, or run a setup step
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

          <ScenarioRunHistorySection suiteId={suite.id} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
