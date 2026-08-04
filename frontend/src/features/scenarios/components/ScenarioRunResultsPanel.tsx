import { CheckCircle2, Play, RotateCcw, XCircle, Zap } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useRunScenarioSuite } from '@/hooks/useRunScenarioSuite'
import { ConcurrencyTimeline } from '@/features/scenarios/components/ConcurrencyTimeline'
import type { AssertionResult, ScenarioSuite, ScenarioThreadResult } from '@/types/scenario'

/** Spread between the earliest and latest thread dispatch timestamp, once every thread has fired. */
function fireSpreadMs(threads: ScenarioThreadResult[]): number | null {
  if (threads.length < 2) return null
  const timestamps = threads.map((t) => t.firedAtMs)
  if (timestamps.some((t) => t === null)) return null
  const values = timestamps as number[]
  return Math.max(...values) - Math.min(...values)
}

interface ScenarioRunResultsPanelProps {
  suite: ScenarioSuite
  open: boolean
  onOpenChange: (open: boolean) => void
}

function threadStatusClass(thread: ScenarioThreadResult): string {
  if (thread.status === 'pending') return 'bg-muted-foreground/30'
  if (thread.status === 'running') return 'bg-muted-foreground animate-pulse'
  if (thread.status === 'success') return 'bg-green-500'
  return 'bg-red-500'
}

function threadLabel(thread: ScenarioThreadResult): string {
  if (thread.status === 'pending') return 'pending'
  if (thread.status === 'running') return 'running…'
  return `${thread.responseStatus ?? '—'} · ${thread.durationMs ?? '—'}ms`
}

function AssertionBadge({ results }: { results: AssertionResult[] }) {
  if (results.length === 0) return null
  const allPass = results.every((r) => r.pass)
  const title = results.map((r) => `${r.pass ? '✓' : '✗'} ${r.label}`).join('\n')
  return (
    <span title={title}>
      {allPass ? (
        <CheckCircle2 size={11} className="text-green-500 shrink-0" aria-label="assertions passed" />
      ) : (
        <XCircle size={11} className="text-red-500 shrink-0" aria-label="assertions failed" />
      )}
    </span>
  )
}

export function ScenarioRunResultsPanel({ suite, open, onOpenChange }: ScenarioRunResultsPanelProps) {
  const { execute, reset, run, isRunning } = useRunScenarioSuite(suite)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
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
              {run.steps.map((step, index) => {
                const spread = fireSpreadMs(step.threads)
                return (
                <div key={step.stepId} className="flex flex-col gap-1.5">
                  <span className="text-xs font-mono text-foreground/90 flex items-center gap-1.5">
                    {index + 1}. {step.label}
                    {spread !== null && (
                      <span
                        className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"
                        title={`All ${step.threads.length} threads fired within ${spread.toFixed(2)}ms of each other`}
                      >
                        <Zap size={10} className="shrink-0" />
                        {spread.toFixed(2)}ms spread
                      </span>
                    )}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {step.threads.map((thread) => {
                      const perThreadResults = step.assertionResults?.perThread[thread.threadIndex] ?? []
                      return (
                        <div
                          key={thread.threadIndex}
                          className="flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-muted/20 text-[10px] font-mono"
                          title={`Thread ${thread.threadIndex + 1}: ${threadLabel(thread)}`}
                        >
                          <span className={`inline-block w-1.5 h-1.5 rounded-full ${threadStatusClass(thread)}`} />
                          {threadLabel(thread)}
                          <AssertionBadge results={perThreadResults} />
                        </div>
                      )
                    })}
                  </div>
                  <ConcurrencyTimeline threads={step.threads} />
                  {step.assertionResults && step.assertionResults.batch.length > 0 && (
                    <div className="flex flex-col gap-0.5 pl-0.5">
                      {step.assertionResults.batch.map((result, resultIndex) => (
                        <div
                          key={resultIndex}
                          className={`flex items-center gap-1 text-[10px] font-mono ${
                            result.pass ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {result.pass ? <CheckCircle2 size={11} className="shrink-0" /> : <XCircle size={11} className="shrink-0" />}
                          {result.label}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )})}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
