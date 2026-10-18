import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Zap, XCircle } from 'lucide-react'
import { ConcurrencyTimeline } from '@/features/scenarios/components/ConcurrencyTimeline'
import { isStoppedOrTimedOut } from '@/lib/requestDispatcher'
import { detectLikelySerializedExecution } from '@/lib/detectSerializedExecution'
import type { AssertionResult, ScenarioStepRun, ScenarioThreadResult } from '@/types/scenario'

/** Spread between the earliest and latest thread dispatch timestamp, once every thread has fired. */
function fireSpreadMs(threads: ScenarioThreadResult[]): number | null {
  if (threads.length < 2) return null
  const timestamps = threads.map((t) => t.firedAtMs)
  if (timestamps.some((t) => t === null)) return null
  const values = timestamps as number[]
  return Math.max(...values) - Math.min(...values)
}

function threadStatusClass(thread: ScenarioThreadResult): string {
  if (thread.status === 'pending') return 'bg-muted-foreground'
  if (thread.status === 'running') return 'bg-muted-foreground animate-pulse'
  if (thread.status === 'success') return 'bg-green-500'
  return 'bg-red-500'
}

function threadLabel(thread: ScenarioThreadResult): string {
  if (thread.status === 'pending') return 'pending'
  if (thread.status === 'running') return 'running…'
  // `responseStatus === 0` is dispatch()'s own sentinel for a genuine network/dispatch
  // failure that never reached a real HTTP response (CLAUDE.md §9) — a bare "0" reads as
  // an unexplained code, indistinguishable at a glance from a typo'd assertion (Phase 6.2
  // impeccable critique: "a failed thread shows a bare red 0 with no text").
  if (thread.responseStatus === 0) {
    // A stopped or timed-out thread says so; any other status-0 failure keeps the generic label.
    const reason = isStoppedOrTimedOut(thread.statusText) ? thread.statusText : 'network/dispatch error'
    return `${reason} · ${thread.durationMs ?? '—'}ms`
  }
  return `${thread.responseStatus ?? '—'} · ${thread.durationMs ?? '—'}ms`
}

/** A rule whose message embeds each thread's own value (an id, a timestamp) is distinct per
 * thread, so the list is capped. */
const MAX_FAILED_RULE_LINES = 5

/** The failed per-thread rules, one line per distinct message with how many threads hit it,
 * so the reason is on screen and not only in a hover title on the thread's ✗ icon. */
function failedPerThreadRules(step: ScenarioStepRun): { label: string; threadCount: number }[] {
  const counts = new Map<string, number>()
  for (const results of step.assertionResults?.perThread ?? []) {
    for (const result of results) {
      if (!result.pass) counts.set(result.label, (counts.get(result.label) ?? 0) + 1)
    }
  }
  return [...counts].map(([label, threadCount]) => ({ label, threadCount }))
}

function AssertionBadge({ results }: { results: AssertionResult[] }) {
  if (results.length === 0) return null
  const allPass = results.every((r) => r.pass)
  const title = results.map((r) => `${r.pass ? '✓' : '✗'} ${r.label}`).join('\n')
  return (
    <span title={title}>
      {allPass ? (
        <CheckCircle2 size={11} className="text-green-700 dark:text-green-400 shrink-0" aria-label="assertions passed" />
      ) : (
        <XCircle size={11} className="text-red-700 dark:text-red-400 shrink-0" aria-label="assertions failed" />
      )}
      {/* The per-rule detail otherwise lives only in a hover `title` on a non-focusable span. */}
      <span className="sr-only">{results.map((r) => `${r.pass ? 'passed' : 'failed'}: ${r.label}`).join('; ')}</span>
    </span>
  )
}

interface ScenarioStepRunViewProps {
  step: ScenarioStepRun
  index: number
  /** What the step checks (`StepRuleSummary`), shown under its heading in the live Run view.
   * Omitted for history rows: a persisted run keeps its results, not the rules it ran with. */
  ruleSummary?: ReactNode
}

export function ScenarioStepRunView({ step, index, ruleSummary }: ScenarioStepRunViewProps) {
  const spread = fireSpreadMs(step.threads)
  const likelySerialized = detectLikelySerializedExecution(step.threads)
  const failedRules = failedPerThreadRules(step)

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-mono text-foreground/90 flex items-center gap-1.5">
        {index + 1}. {step.label}
        {/* Sync had deleted the step's endpoint when this ran (ADR 037 §6.4). */}
        {step.detachedFrom && (
          <span
            className="rounded-sm border border-border px-1 font-sans text-[10px] text-muted-foreground"
            title={`Its endpoint ${step.detachedFrom} was deleted by sync; the step sent its own request.`}
          >
            detached
          </span>
        )}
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
      {ruleSummary}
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
      {likelySerialized && (
        <div className="flex items-start gap-1 text-[10px] text-amber-700 dark:text-amber-400" role="status">
          <AlertTriangle size={11} className="shrink-0 mt-0.5" />
          <span>
            Responses may be serialized — this dev server appears to be running in single-worker mode; concurrency
            results may understate real overlap.
          </span>
        </div>
      )}
      {failedRules.length > 0 && (
        <div className="flex flex-col gap-0.5 pl-0.5">
          {failedRules.slice(0, MAX_FAILED_RULE_LINES).map(({ label, threadCount }) => (
            <div key={label} className="flex items-start gap-1 text-[10px] font-mono text-red-700 dark:text-red-400">
              <XCircle size={11} className="shrink-0 mt-px" />
              <span className="min-w-0 break-words">
                {label}
                <span className="text-muted-foreground">
                  {' '}· {threadCount} of {step.threads.length} threads
                </span>
              </span>
            </div>
          ))}
          {failedRules.length > MAX_FAILED_RULE_LINES && (
            <div className="pl-3.5 text-[10px] text-muted-foreground">
              +{failedRules.length - MAX_FAILED_RULE_LINES} more distinct failures — hover a thread's ✗ for its own
            </div>
          )}
        </div>
      )}
      {step.assertionResults && step.assertionResults.batch.length > 0 && (
        <div className="flex flex-col gap-0.5 pl-0.5">
          {step.assertionResults.batch.map((result, resultIndex) => (
            <div
              key={resultIndex}
              className={`flex items-center gap-1 text-[10px] font-mono ${
                result.pass ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'
              }`}
            >
              {result.pass ? <CheckCircle2 size={11} className="shrink-0" /> : <XCircle size={11} className="shrink-0" />}
              {result.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
