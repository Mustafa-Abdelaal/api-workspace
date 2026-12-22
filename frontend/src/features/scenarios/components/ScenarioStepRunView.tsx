import { memo, useId, useState } from 'react'
import { AlertTriangle, Bug, Check, CheckCircle2, ChevronDown, ChevronRight, Eye, EyeOff, KeyRound, RotateCcw, Zap, XCircle } from 'lucide-react'
import { stepRunVerdict, isRunFailure } from '@/lib/stepRunVerdict'
import { Button } from '@/components/ui/button'
import { JsonBlock } from '@/components/ReadableJson'
import { buildStepBugReport } from '@/lib/bugReport'
import { copyToClipboard } from '@/lib/clipboard'
import { MethodBadge } from '@/components/MethodBadge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { ConcurrencyTimeline } from '@/features/scenarios/components/ConcurrencyTimeline'
import { threadTones, toneClass, unjudgedStatusClass, type ThreadTone } from '@/lib/threadTone'
import { isStoppedOrTimedOut } from '@/lib/requestDispatcher'
import { detectLikelySerializedExecution } from '@/lib/detectSerializedExecution'
import { StepRuleSummary } from '@/features/scenarios/components/StepRuleSummary'
import { LoginTokenRejectedNotice } from '@/features/scenarios/components/LoginTokenRejectedNotice'
import type { RefreshAuthTokenResult } from '@/hooks/useRefreshAuthToken'
import type { AssertionResult, ScenarioStepRun, ScenarioThreadResult, StepAssertionConfig } from '@/types/scenario'

/** Spread between the earliest and latest thread dispatch timestamp, once every thread has fired. */
function fireSpreadMs(threads: ScenarioThreadResult[]): number | null {
  if (threads.length < 2) return null
  const timestamps = threads.map((t) => t.firedAtMs)
  if (timestamps.some((t) => t === null)) return null
  const values = timestamps as number[]
  return Math.max(...values) - Math.min(...values)
}

function threadStatusClass(thread: ScenarioThreadResult, tone?: ThreadTone | null, rulesPending?: boolean): string {
  if (thread.status === 'pending') return 'bg-muted-foreground'
  if (thread.status === 'running') return 'bg-muted-foreground animate-pulse motion-reduce:animate-none'
  if (rulesPending) return 'bg-muted-foreground'
  if (tone) return toneClass(tone)
  return unjudgedStatusClass(thread.responseStatus)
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

/** The threads that got exactly this thread's response (same status and body), itself included —
 * a 5-thread race that returned four identical 409s reads as one "4 × 409". */
function sameResponseThreads(threads: ScenarioThreadResult[], thread: ScenarioThreadResult): ScenarioThreadResult[] {
  return threads.filter(
    (other) =>
      other.status !== 'pending' &&
      other.status !== 'running' &&
      other.responseStatus === thread.responseStatus &&
      other.responseBody === thread.responseBody,
  )
}

function threadText(step: ScenarioStepRun, threadIndex: number): string {
  const thread = step.threads.find((t) => t.threadIndex === threadIndex)
  const labels = (step.assertionResults?.perThread[threadIndex] ?? []).map((result) => result.label)
  return JSON.stringify([step.request?.url, thread?.responseBody, labels])
}

/** One thread's outcome, opened from its chip (UX-workflow-failed-step-no-response): the request
 * line the step sent, this thread's failed rules, and the response body it got back — with
 * credentials masked until "Show credentials" (UX-workflow-secrets-in-run-history). */
function ThreadDetail({
  id,
  maskedStep,
  rawStep,
  threadIndex,
  workflowName,
  environmentName,
}: {
  id: string
  maskedStep: ScenarioStepRun
  rawStep: ScenarioStepRun
  threadIndex: number
  workflowName?: string
  environmentName?: string | null
}) {
  const [revealed, setRevealed] = useState(false)
  const [reportCopied, setReportCopied] = useState(false)
  const hasCredentials = maskedStep !== rawStep && threadText(maskedStep, threadIndex) !== threadText(rawStep, threadIndex)
  const step = revealed ? rawStep : maskedStep
  const thread = step.threads.find((t) => t.threadIndex === threadIndex)
  if (!thread) return null
  const same = sameResponseThreads(step.threads, thread)
  const failed = (step.assertionResults?.perThread[thread.threadIndex] ?? []).filter((result) => !result.pass)
  const noResponse = thread.responseStatus === 0

  async function handleCopyReport(name: string, anchor: Element) {
    // Always the masked step, whatever Show credentials has on screen.
    const report = buildStepBugReport({ workflowName: name, step: maskedStep, threadIndex, environmentName })
    if (!(await copyToClipboard(report, anchor))) return
    setReportCopied(true)
    setTimeout(() => setReportCopied(false), 1500)
  }

  return (
    <div id={id} className="flex flex-col gap-1.5 rounded-sm border border-border bg-muted/10 p-2 max-w-3xl">
      <div className="flex flex-wrap items-center gap-x-1.5 text-[10px] font-mono text-foreground/90">
        <span className="font-medium">Thread {thread.threadIndex + 1}</span>
        <span>· {threadLabel(thread)}</span>
        {same.length > 1 && (
          <span className="font-sans text-muted-foreground">
            · {same.length} × this response (threads {same.map((t) => t.threadIndex + 1).join(', ')})
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {hasCredentials && (
            <Button variant="ghost" size="xs" className="font-sans" onClick={() => setRevealed((r) => !r)}>
              {revealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {revealed ? 'Hide credentials' : 'Show credentials'}
            </Button>
          )}
          {workflowName !== undefined && (
            <Button
              variant="ghost"
              size="xs"
              className="font-sans"
              title="Copy bug report: Markdown with the request line, failed rules and response, credentials hidden"
              onClick={(e) => handleCopyReport(workflowName, e.currentTarget)}
            >
              {reportCopied ? <Check className="text-green-700 dark:text-green-400" aria-hidden="true" /> : <Bug aria-hidden="true" />}
              Copy bug report
            </Button>
          )}
          <span className="sr-only" role="status">{reportCopied ? 'Bug report copied' : ''}</span>
        </div>
      </div>
      {step.request && (
        <div className="flex min-w-0 items-start gap-1.5">
          <MethodBadge method={step.request.method} className="w-12 shrink-0 text-[10px]" />
          <span className="min-w-0 break-all text-[10px] font-mono text-foreground/90" title="The request this step sent">
            {step.request.url}
          </span>
        </div>
      )}
      {failed.length > 0 && (
        <ul className="flex flex-col gap-0.5" aria-label={`Thread ${thread.threadIndex + 1} failed rules`}>
          {failed.map((result, index) => (
            <li key={index} className="flex items-start gap-1 text-[10px] font-mono text-red-700 dark:text-red-400">
              <XCircle size={11} className="mt-px shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{result.label}</span>
            </li>
          ))}
        </ul>
      )}
      {noResponse ? (
        <p className="text-[10px] text-muted-foreground">No response came back, so there is no body to show.</p>
      ) : thread.responseBody ? (
        <JsonBlock text={thread.responseBody} label={`Thread ${thread.threadIndex + 1} response body`} maxHeightClassName="max-h-64" />
      ) : (
        <p className="text-[10px] text-muted-foreground">The response had no body.</p>
      )}
    </div>
  )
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
  /** The same step with its credentials masked (`redactRunForHistory`), shown by default; the
   *  thread detail can reveal `step` itself. Omitted, `step` is shown as it is. */
  maskedStep?: ScenarioStepRun
  index: number
  /** Shows what the step checks (`StepRuleSummary`) under its heading in the live Run view, from
   * `assertions` and `resourceName`. Omitted for history rows: a persisted run keeps its results,
   * not the rules it ran with. Plain data, not a built element, so `memo` can skip an unchanged step. */
  showRuleSummary?: boolean
  assertions?: StepAssertionConfig | null
  resourceName?: (resourceId: string) => string | undefined
  /** Shows the Refresh token prompt under this step's results (the live Run view, after a
   * rejected Login Token Automation token); `onRefreshToken` gets this step's id. */
  tokenRejected?: boolean
  onRefreshToken?: (stepId: string) => Promise<RefreshAuthTokenResult>
  isRefreshingToken?: boolean
  /** When true and every thread settled with 401, renders an amber "No login" marker. */
  noLogin?: boolean
  /** When true, the step has rules but its results have not been judged yet (live run settling):
   *  settled threads stay neutral (grey) instead of falling back to HTTP-class colours. */
  rulesPending?: boolean
  /** Set once the run has finished: a passed step then shows only its heading until it is opened
   *  (UX-workflow-run-collapse-passed). Failed, errored and unchecked steps stay open. */
  collapsible?: boolean
  /** History rows only, so the live Run view's memoised steps never receive it: re-runs the
   *  Workflow from this step onward as a new run. */
  rerunFrom?: { title: string; disabled: boolean; onClick: () => void }
  /** For a thread's Copy bug report, offered when the Workflow is named. Plain strings, for `memo`. */
  workflowName?: string
  /** The environment the run used: `null` for none, omitted when it wasn't recorded. */
  environmentName?: string | null
}

const NO_LOGIN_HINT = 'Set Auth to Inherit and pick a login, or use ' + '{{token}}.'

export const ScenarioStepRunView = memo(function ScenarioStepRunView({
  step: rawStep,
  maskedStep,
  index,
  showRuleSummary,
  assertions,
  resourceName,
  tokenRejected,
  onRefreshToken,
  isRefreshingToken,
  noLogin,
  rulesPending,
  collapsible,
  rerunFrom,
  workflowName,
  environmentName,
}: ScenarioStepRunViewProps) {
  const step = maskedStep ?? rawStep
  const verdict = stepRunVerdict(rawStep)
  const [openedByUser, setOpenedByUser] = useState(false)
  const canCollapse = !!collapsible && !rulesPending && verdict === 'passed'
  const collapsed = canCollapse && !openedByUser
  const bodyId = useId()
  const spread = fireSpreadMs(step.threads)
  const likelySerialized = detectLikelySerializedExecution(step.threads)
  const failedRules = failedPerThreadRules(step)
  const tones = threadTones(step)
  const [openThreadIndex, setOpenThreadIndex] = useState<number | null>(null)
  const detailId = useId()
  const openThread = step.threads.find(
    (thread) => thread.threadIndex === openThreadIndex && thread.status !== 'pending' && thread.status !== 'running',
  )

  return (
    <div
      className="flex flex-col gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      data-run-failure={isRunFailure(rawStep) && !rulesPending ? 'true' : undefined}
      tabIndex={isRunFailure(rawStep) && !rulesPending ? -1 : undefined}
    >
      <span className="text-xs font-mono text-foreground/90 flex items-center gap-1.5">
        {canCollapse && (
          <button
            type="button"
            className="inline-flex shrink-0 rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            aria-label={`${collapsed ? 'Expand' : 'Collapse'} step ${index + 1}`}
            onClick={() => setOpenedByUser((open) => !open)}
          >
            {collapsed ? <ChevronRight size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
          </button>
        )}
        {!rulesPending && verdict === 'passed' && (
          <CheckCircle2 size={12} className="text-green-700 dark:text-green-400 shrink-0" aria-label="Step passed" />
        )}
        {!rulesPending && verdict === 'failed' && (
          <XCircle size={12} className="text-red-700 dark:text-red-400 shrink-0" aria-label="Step failed" />
        )}
        {!rulesPending && verdict === 'error' && (
          <AlertTriangle size={12} className="text-amber-700 dark:text-amber-400 shrink-0" aria-label="Step error" />
        )}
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
        {/* The login this step sent (ADR 039 §7): the name as it was when the step ran. */}
        {step.loginName && (
          <span
            className="max-w-28 truncate rounded-sm border border-border px-1 font-sans text-[10px] text-muted-foreground"
            title={`This step sent the login ${step.loginName}.`}
          >
            as {step.loginName}
          </span>
        )}
        {/* No login marker: step sent no credentials and every thread got 401 (UX-workflow-shared-literal-token). */}
        {noLogin && step.threads.length > 0 && step.threads.every((t) => t.status !== 'pending' && t.status !== 'running' && t.responseStatus === 401) && (
          <Tooltip>
            <TooltipTrigger
              className="inline-flex items-center gap-0.5 rounded-sm border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 px-1 font-sans text-[10px] text-amber-700 dark:text-amber-400 cursor-default"
              aria-label={'No login: ' + NO_LOGIN_HINT}
            >
              <KeyRound size={10} className="shrink-0" aria-hidden="true" />
              No login
            </TooltipTrigger>
            <TooltipContent side="bottom" align="end" className="max-w-sm">
              {NO_LOGIN_HINT}
            </TooltipContent>
          </Tooltip>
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
        {rerunFrom && (
          <button
            type="button"
            className="ml-auto inline-flex h-6 w-6 items-center justify-center shrink-0 rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 -my-1"
            aria-label={`Run from step ${index + 1} onward`}
            title={rerunFrom.title}
            disabled={rerunFrom.disabled}
            onClick={rerunFrom.onClick}
          >
            <RotateCcw size={11} aria-hidden="true" />
          </button>
        )}
      </span>
      {!collapsed && (
      <div id={bodyId} className="flex flex-col gap-1.5">
      {showRuleSummary && (
        <StepRuleSummary assertions={assertions} threadCount={step.threads.length} resourceName={resourceName} />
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
      <div className="flex flex-wrap gap-1.5">
        {step.threads.map((thread) => {
          const perThreadResults = step.assertionResults?.perThread[thread.threadIndex] ?? []
          const answered = thread.status !== 'pending' && thread.status !== 'running'
          const open = openThread?.threadIndex === thread.threadIndex
          return (
            // A thread chip opens what that thread sent and got back (UX-workflow-failed-step-no-response).
            <button
              type="button"
              key={thread.threadIndex}
              className={cn(
                'flex h-6 items-center gap-1 px-1.5 rounded-sm bg-muted/20 text-[10px] font-mono',
                'hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'disabled:pointer-events-none',
                open && 'bg-muted/60 text-foreground',
              )}
              title={`Thread ${thread.threadIndex + 1}: ${threadLabel(thread)}${answered ? ' · show its request and response' : ''}`}
              aria-label={[
                `Thread ${thread.threadIndex + 1}: ${threadLabel(thread)}`,
                ...perThreadResults.map((r) => `${r.pass ? 'passed' : 'failed'}: ${r.label}`),
              ].join('; ')}
              aria-expanded={answered ? open : undefined}
              aria-controls={open ? detailId : undefined}
              disabled={!answered}
              onClick={() => setOpenThreadIndex(open ? null : thread.threadIndex)}
            >
              <span className={`inline-block w-1.5 h-1.5 rounded-full ${threadStatusClass(thread, tones?.[thread.threadIndex], rulesPending)}`} aria-hidden="true" />
              {threadLabel(thread)}
              <AssertionBadge results={perThreadResults} />
            </button>
          )
        })}
      </div>
      {openThread && (
        <ThreadDetail key={openThread.threadIndex} id={detailId} maskedStep={step} rawStep={rawStep} threadIndex={openThread.threadIndex} workflowName={workflowName} environmentName={environmentName} />
      )}
      {step.threads.length > 1 && (
        <ConcurrencyTimeline threads={step.threads} tones={tones} rulesPending={rulesPending} />
      )}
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
              +{failedRules.length - MAX_FAILED_RULE_LINES} more distinct failures — open a thread for its own
            </div>
          )}
        </div>
      )}
      {tokenRejected && onRefreshToken && (
        <LoginTokenRejectedNotice onRefresh={() => onRefreshToken(rawStep.stepId)} isRefreshing={!!isRefreshingToken} />
      )}
      </div>
      )}
    </div>
  )
})
