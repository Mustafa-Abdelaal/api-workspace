import { useEffect, useRef } from 'react'
import { Play, RotateCcw } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useRunScenarioSuite } from '@/hooks/useRunScenarioSuite'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { ScenarioRunHistorySection } from '@/features/scenarios/components/ScenarioRunHistorySection'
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
          <DialogTitle className="text-sm font-medium font-mono">{suite.name}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {suite.steps.length} step{suite.steps.length === 1 ? '' : 's'} · {suite.thread_count} thread
              {suite.thread_count === 1 ? '' : 's'} · {suite.delay_ms}ms delay
            </span>
            <div className="flex items-center gap-2">
              {run?.status === 'done' && (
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
              No runs yet. Click Run to fire this suite's steps in order.
            </p>
          )}

          {run && Object.keys(run.threadVariables).length > 0 && (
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

          {run && (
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
