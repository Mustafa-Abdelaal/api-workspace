import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ChevronRight, Download, GitCompare, History, RotateCcw } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useScenarioRunList } from '@/features/scenarios/queries/useScenarioRunList'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { RunStepMarks } from './RunStepMarks'
import { ThreadVariableChip } from '@/features/scenarios/components/ThreadVariableChip'
import { looksSecretLike } from '@/lib/headerDedupe'
import { useUIStore } from '@/lib/store'
import type { SecretKeyTest } from '@/lib/secretVariables'
import { redactRunForHistory } from '@/lib/scenarioRunRedaction'
import { saveTextFile, scenarioRunExportJson, scenarioRunFileName, scenarioRunJUnitXml } from '@/lib/scenarioRunExport'
import { RunOutcomeBadge } from '@/features/scenarios/components/RunOutcomeBadge'
import { RunComparisonView } from '@/features/scenarios/components/RunComparisonView'
import { computeRunOutcome, countStepsWithFailedAssertions } from '@/lib/scenarioRunOutcome'
import { computeFlakyAssertions, runEnvironmentLabel, type FlakyAssertion } from '@/lib/scenarioFlakiness'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

interface ScenarioRunHistorySectionProps {
  suiteId: string
  /** Names exported run files and the JUnit report's suite. */
  suiteName?: string
  /** Steps now set to Skip in runs: a re-run of failed steps leaves them out (UX-workflow-postman-runner-parity). */
  skippedStepIds?: ReadonlySet<string>
  /** `false` when the suite has any `extract` rule anywhere — re-running an arbitrary failed
   * subset can't safely reproduce the Shared Thread Variables pool a later step's extraction
   * might depend on, so the affordance stays visible-but-disabled with a reason rather than
   * silently absent (2026-08-21 UX audit, "re-run failed steps only"). Defaults to `true` so
   * call sites that don't care about this (most existing tests) don't need to pass it. */
  canReRunFailedSteps?: boolean
  /**
   * When the suite extracts variables, returns the steps to send for a chained re-run:
   * earlier variable-setting steps plus the failed steps. Optional — a caller that does not
   * pass it keeps today's disabled button + tooltip; `ScenarioRunView` always passes it.
   */
  planReRun?: (failedStepIds: string[]) => string[]
  /**
   * Re-run the Workflow from a chosen step onward: returns the steps to send (earlier
   * extracting steps, then the chosen step and every enabled step after it). Optional —
   * when omitted no step heading gets a restart icon.
   */
  planFromStep?: (stepId: string) => string[]
  isRunning?: boolean
  onReRunFailedSteps?: (stepIds: string[]) => void
  /** The project's Secret switches (`useSecretKeyTest`); the name guess when omitted. */
  isSecretKey?: SecretKeyTest
}

/**
 * `true`/`false` once a blocking step's own assertions all/some failed; `null` when the
 * step had no assertions configured (or is itself non-blocking) — scoped to one step, so
 * a passing race-step assertion stays visible even when the run's aggregate outcome
 * collapsed to `assertions_failed`/`run_error` because an unrelated step failed.
 */
function stepPassed(step: ScenarioStepRun): boolean | null {
  if (step.blocking === false) return null
  const results = [...(step.assertionResults?.perThread.flat() ?? []), ...(step.assertionResults?.batch ?? [])]
  if (results.length === 0) return null
  return results.every((result) => result.pass)
}

/** `N/M steps passed` — only counting blocking steps that actually configured assertions. `null` if none did.
 *  `notCounted.continueOnFailure` — steps with `blocking: false` ("continue on failure"); `notCounted.noChecks`
 *  — blocking steps that configured no assertions. The visible text stays `N/M steps passed`; the reasons
 *  move into the fraction's title. */
interface StepPassFraction {
  passed: number
  total: number
  notCounted: { continueOnFailure: number; noChecks: number }
}

function stepPassFraction(steps: ScenarioStepRun[]): StepPassFraction | null {
  const counted: boolean[] = []
  let continueOnFailure = 0
  let noChecks = 0
  for (const step of steps) {
    if (step.blocking === false) {
      continueOnFailure += 1
      continue
    }
    const results = [...(step.assertionResults?.perThread.flat() ?? []), ...(step.assertionResults?.batch ?? [])]
    if (results.length === 0) {
      noChecks += 1
      continue
    }
    counted.push(results.every((result) => result.pass))
  }
  if (counted.length === 0) return null
  return { passed: counted.filter(Boolean).length, total: counted.length, notCounted: { continueOnFailure, noChecks } }
}

/** `N of M checked steps passed`, plus one `·`-separated clause per "not counted" reason. */
function fractionTitle(fraction: StepPassFraction): string {
  let title = `${fraction.passed} of ${fraction.total} checked steps passed`
  const reasons: string[] = []
  if (fraction.notCounted.continueOnFailure > 0) {
    reasons.push(`${fraction.notCounted.continueOnFailure} not counted (continue on failure)`)
  }
  if (fraction.notCounted.noChecks > 0) {
    reasons.push(`${fraction.notCounted.noChecks} not counted (no checks)`)
  }
  if (reasons.length > 0) title += ` · ${reasons.join(', ')}`
  return title
}

/** A blocking step counts as failed for "re-run failed steps" when it never got a real
 * response at all (`responseStatus === 0`, `dispatch()`'s own signal for a genuine
 * network/dispatch failure — see `scenarioRunOutcome.ts`) or its own assertions didn't all
 * pass. A step with no assertions configured and a real response is never "failed" here. */
function isStepFailed(step: ScenarioStepRun): boolean {
  if (step.blocking === false) return false
  if (step.threads.some((t) => t.responseStatus === 0)) return true
  return stepPassed(step) === false
}

const NO_SKIPPED_STEPS: ReadonlySet<string> = new Set()
interface ScenarioRunHistoryRowProps {
  run: ScenarioRun
  suiteName: string
  skippedStepIds: ReadonlySet<string>
  selected: boolean
  /** Why this row can't be picked right now, or `null` when it can — shown as the checkbox's
   * hover title; the same reason is always on screen in the section header's compare hint. */
  selectionDisabledReason: string | null
  onToggleSelect: () => void
  canReRunFailedSteps: boolean
  /**
   * When the suite extracts variables, returns the steps to send for a chained re-run:
   * earlier variable-setting steps plus the failed steps. Undefined keeps the plain
   * disabled-button behaviour.
   */
  planReRun?: (failedStepIds: string[]) => string[]
  /**
   * Re-run the Workflow from a chosen step onward: returns the steps to send. Undefined
   * means no step heading gets a restart icon.
   */
  planFromStep?: (stepId: string) => string[]
  isRunning: boolean
  onReRunFailedSteps: (stepIds: string[]) => void
  isSecretKey: SecretKeyTest
}

function ScenarioRunHistoryRow({
  run,
  suiteName,
  skippedStepIds,
  selected,
  selectionDisabledReason,
  onToggleSelect,
  canReRunFailedSteps,
  planReRun,
  planFromStep,
  isRunning,
  onReRunFailedSteps,
  isSecretKey,
}: ScenarioRunHistoryRowProps) {
  const setScenarioLinkedRun = useUIStore((s) => s.setScenarioLinkedRun)
  /** This row is the linked run from a `?w=&run=` URL — starts expanded and owns `run=`. */
  const linked = useUIStore((s) => s.scenarioLinkedRunId[run.scenario_suite_id]) === run.id
  const [expanded, setExpanded] = useState(linked)
  const rowRef = useRef<HTMLDivElement>(null)
  // Unique per row so multiple History rows don't share one described-by target.
  const fractionDescribedById = useId()

  // A link that landed on this run opens its row already expanded — scroll it into view.
  useEffect(() => {
    if (linked) rowRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [linked])

  const fraction = stepPassFraction(run.steps)
  const failedStepIds = run.steps.filter(isStepFailed).map((step) => step.stepId)
  // A failed step since set to Skip in runs isn't re-run, so it isn't counted either.
  const reRunStepIds = failedStepIds.filter((id) => !skippedStepIds.has(id))
  const allFailedSkipped = failedStepIds.length > 0 && reRunStepIds.length === 0
  // Chained re-run: the suite extracts variables, so replay the earlier steps that set
  // variables once, then the failed ones, as a new run.
  const chained = !canReRunFailedSteps && planReRun !== undefined
  const replayStepIds = chained ? planReRun(reRunStepIds) : reRunStepIds
  const fromStep = run.steps.findIndex((s) => s.stepId === reRunStepIds[0]) + 1
  const replayedEarlierCount = replayStepIds.length - reRunStepIds.length
  // Recomputed live from the persisted `steps` snapshot rather than trusting the legacy
  // `run.passed` boolean — makes the three-state distinction available for every historical
  // row regardless of when it was persisted (Phase 6.2 P1-10). A persisted run is never
  // itself the `blocked` pre-flight state (that path never reaches `persistRun`), so `false`.
  const outcome = computeRunOutcome(run.steps, false)
  const runLabel = new Date(run.created_at).toLocaleString()
  // Runs saved since UX-workflow-secrets-in-run-history are stored masked; an older run's
  // credential fields and credential-like values are masked on screen, revealed per thread.
  const maskedSteps = useMemo(() => redactRunForHistory(run.steps, run.thread_variables, new Set(), []).steps, [run])
  const rerunFromList = useMemo(() => {
    if (!planFromStep) return run.steps.map(() => undefined)
    return run.steps.map((step, index) => {
      const fromIds = planFromStep(step.stepId) ?? []
      if (fromIds.length === 0) return undefined
      const earlierCount = fromIds.indexOf(step.stepId)
      return {
        title:
          earlierCount === 0
            ? `Runs from step ${index + 1} onward, as a new run`
            : `Replays ${earlierCount} earlier step${earlierCount === 1 ? '' : 's'} that set variables, then runs from step ${index + 1} onward, as a new run`,
        disabled: isRunning,
        onClick: () => onReRunFailedSteps(fromIds),
      }
    })
  }, [run.steps, planFromStep, isRunning, onReRunFailedSteps])

  // Opening makes this row the linked run (the last one opened wins in the URL);
  // collapsing the linked row clears the link. Closing another row leaves it.
  function handleToggle() {
    const next = !expanded
    setExpanded(next)
    if (next) {
      setScenarioLinkedRun(run.scenario_suite_id, run.id)
    } else if (linked) {
      setScenarioLinkedRun(run.scenario_suite_id, null)
    }
  }

  return (
    <div ref={rowRef} className="flex flex-col gap-1.5 rounded-sm bg-muted/10">
      <div className="flex items-center gap-1">
        {/* WF-04 — a plain wrapper, not a <label>: the row's expand button sits right beside it,
            and the checkbox's enlarged hit area is kept inside this 24px cell so a click on the
            chevron expands and a click on the box selects. */}
        <div className="flex items-center justify-center h-7 w-6 shrink-0" title={selectionDisabledReason ?? undefined}>
          <Checkbox
            checked={selected}
            onCheckedChange={onToggleSelect}
            disabled={selectionDisabledReason !== null}
            aria-label={`Select run from ${runLabel} for comparison`}
            className="h-3.5 w-3.5 after:-inset-x-[5px]"
          />
        </div>
        <button
          type="button"
          className="h-7 px-1.5 flex items-center gap-1.5 flex-1 text-left rounded-sm hover:bg-accent hover:text-accent-foreground"
          onClick={handleToggle}
          aria-expanded={expanded}
          aria-describedby={fraction ? fractionDescribedById : undefined}
        >
          <ChevronRight
            size={12}
            className={`shrink-0 text-muted-foreground transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
          <span className="text-[11px] font-mono text-foreground/80 flex-1 truncate">
            {runLabel}
          </span>
          {/* Where and by whom (ADR 037 §6.2), so local, staging and prod runs never mix unlabelled. */}
          <span className="text-[10px] text-muted-foreground shrink-0 max-w-[30%] truncate" title="Environment the run used">
            {runEnvironmentLabel(run)}
          </span>
          {run.created_by_name && (
            <span className="text-[10px] text-muted-foreground shrink-0 max-w-[20%] truncate" title="Run by">
              {run.created_by_name}
            </span>
          )}
          <span className="text-[10px] text-muted-foreground shrink-0">
            {run.steps.length} step{run.steps.length === 1 ? '' : 's'}
          </span>
          <RunStepMarks steps={run.steps} />
          {fraction && (
            <>
              <span className="text-[10px] text-muted-foreground shrink-0" title={fractionTitle(fraction)}>
                {fraction.passed}/{fraction.total} steps passed
              </span>
              <span id={fractionDescribedById} className="sr-only">
                {fractionTitle(fraction)}
              </span>
            </>
          )}
          <RunOutcomeBadge
            outcome={outcome}
            additionalAssertionFailureCount={countStepsWithFailedAssertions(run.steps)}
          />
        </button>
      </div>

      {expanded && (
        <div className="flex flex-col gap-3 pl-4 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            {failedStepIds.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[10px]"
                disabled={(!canReRunFailedSteps && !chained) || isRunning || allFailedSkipped}
                title={
                  chained
                    ? replayedEarlierCount === 0
                      ? `Re-run ${reRunStepIds.length} failed step${reRunStepIds.length === 1 ? '' : 's'} as a new run`
                      : `Replays ${replayedEarlierCount} earlier step${replayedEarlierCount === 1 ? '' : 's'} that set variables, then ${reRunStepIds.length} failed step${reRunStepIds.length === 1 ? '' : 's'}, as a new run`
                    : canReRunFailedSteps
                      ? `Re-run ${reRunStepIds.length} failed step${reRunStepIds.length === 1 ? '' : 's'} as a new run`
                      : 'Unavailable — this suite extracts variables between steps, so a partial re-run could read a stale or missing value'
                }
                onClick={() => onReRunFailedSteps(replayStepIds)}
              >
                <RotateCcw size={11} className="mr-1" />
                {chained ? `Re-run from step ${fromStep}` : `Re-run failed step${(allFailedSkipped ? failedStepIds : reRunStepIds).length === 1 ? '' : 's'}`}
              </Button>
            )}
            {allFailedSkipped && (
              <span className="text-[10px] text-muted-foreground">
                Every failed step is now skipped in runs. Turn one back on in Edit to re-run it.
              </span>
            )}
            {!allFailedSkipped && reRunStepIds.length < failedStepIds.length && (
              <span className="text-[10px] text-muted-foreground">
                {failedStepIds.length - reRunStepIds.length} skipped failed step{failedStepIds.length - reRunStepIds.length === 1 ? ' is' : 's are'} left out.
              </span>
            )}
            {/* UX-workflow-postman-runner-parity — the masked run, as History shows it. */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[10px]"
              title="Download this run as JSON, with credentials masked"
              onClick={() => saveTextFile(scenarioRunFileName(suiteName, run, 'json'), scenarioRunExportJson(run, suiteName), 'application/json')}
            >
              <Download size={11} className="mr-1" />
              Export JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[10px]"
              title="Download this run as a JUnit XML report for CI, with credentials masked"
              onClick={() => saveTextFile(scenarioRunFileName(suiteName, run, 'xml'), scenarioRunJUnitXml(run, suiteName), 'application/xml')}
            >
              <Download size={11} className="mr-1" />
              Export JUnit
            </Button>
          </div>
          {Object.keys(run.thread_variables).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {/* Runs saved since UX-workflow-secrets-in-run-history store credentials as
                  [redacted]; an older run's credential-like value is at least masked on screen. */}
              {Object.entries(run.thread_variables).map(([key, value]) => (
                <ThreadVariableChip key={key} name={key} value={value} secret={isSecretKey(key)} />
              ))}
            </div>
          )}
          {run.steps.map((step, index) => (
            <ScenarioStepRunView
              key={step.stepId}
              step={step}
              maskedStep={maskedSteps[index]}
              workflowName={suiteName}
              environmentName={run.environment_name ?? undefined}
              index={index}
              collapsible
              rerunFrom={rerunFromList[index]}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** One row per flaky rule — a compact pass/fail dot sequence, oldest run first, so the
 * flip pattern (not just "it's flaky") is visible at a glance. */
function FlakyAssertionRow({ flaky }: { flaky: FlakyAssertion }) {
  const passedRuns = flaky.passHistory.filter(Boolean).length
  return (
    <div className="flex items-center gap-2 px-1.5">
      <div
        className="flex items-center gap-0.5 shrink-0"
        title={`${passedRuns}/${flaky.passHistory.length} runs passed`}
        role="img"
        aria-label={`Passed ${passedRuns} of ${flaky.passHistory.length} runs, oldest first: ${flaky.passHistory.map((passed) => (passed ? 'pass' : 'fail')).join(', ')}`}
      >
        {flaky.passHistory.map((passed, index) => (
          <span
            key={index}
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${passed ? 'bg-green-500' : 'bg-red-500'}`}
          />
        ))}
        <span className="ml-0.5 text-[10px] font-mono text-muted-foreground" aria-hidden="true">
          {passedRuns}/{flaky.passHistory.length}
        </span>
      </div>
      <span className="text-[10px] font-mono text-foreground/80 truncate">
        {flaky.environmentName !== null && <span className="text-muted-foreground">[{flaky.environmentName}] </span>}
        <span className="text-muted-foreground">{flaky.stepLabel}:</span> {flaky.label}
      </span>
    </div>
  )
}

function FlakyAssertionsBanner({ runs }: { runs: ScenarioRun[] }) {
  const flaky = useMemo(() => computeFlakyAssertions(runs), [runs])
  if (flaky.length === 0) return null

  return (
    <div className="flex flex-col gap-1 rounded-sm bg-amber-500/10 ring-1 ring-amber-500/30 py-1.5">
      <span className="flex items-center gap-1 px-1.5 text-[10px] font-medium text-amber-800 dark:text-amber-400">
        <AlertTriangle size={11} aria-hidden="true" />
        Flaky assertion{flaky.length === 1 ? '' : 's'} — inconsistent across recent runs in the same environment
      </span>
      {flaky.map((f) => (
        <FlakyAssertionRow key={`${f.environmentName ?? ''}-${f.stepId}-${f.kind}-${f.ruleIndex}`} flaky={f} />
      ))}
    </div>
  )
}

export function ScenarioRunHistorySection({
  suiteId,
  suiteName = 'workflow',
  skippedStepIds = NO_SKIPPED_STEPS,
  canReRunFailedSteps = true,
  planReRun,
  planFromStep,
  isRunning = false,
  onReRunFailedSteps = () => {},
  isSecretKey = looksSecretLike,
}: ScenarioRunHistorySectionProps) {
  const { data: runs, isLoading, isError } = useScenarioRunList(suiteId)
  const [selectedRunIds, setSelectedRunIds] = useState<string[]>([])
  const [compareOpen, setCompareOpen] = useState(false)

  function toggleSelect(runId: string) {
    setSelectedRunIds((current) => {
      if (current.includes(runId)) return current.filter((id) => id !== runId)
      if (current.length >= 2) return current
      return [...current, runId]
    })
  }

  const runA = runs?.find((r) => r.id === selectedRunIds[0])
  const runB = runs?.find((r) => r.id === selectedRunIds[1])
  const canCompare = selectedRunIds.length === 2
  const runCount = runs?.length ?? 0
  const compareHintId = useId()
  // WF-04 — the selection state is always spelled out, so a click that changes nothing
  // else on screen (the first pick) or can't happen (a third pick) still reads as handled.
  const compareHint =
    runCount < 2
      ? 'Compare needs 2 runs — run again to get a second'
      : selectedRunIds.length === 0
        ? 'Select 2 runs to compare'
        : selectedRunIds.length === 1
          ? 'Select 1 more run to compare'
          : '2 selected — unselect one to pick a different run'

  function selectionDisabledReason(runId: string): string | null {
    if (runCount < 2) return 'Compare needs at least 2 runs'
    if (selectedRunIds.length >= 2 && !selectedRunIds.includes(runId)) {
      return 'Two runs are already selected — unselect one first'
    }
    return null
  }

  return (
    <div className="flex flex-col gap-1.5 pt-2 border-t border-border/50">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          <History size={11} />
          History
        </span>
        {runCount > 0 && (
          <div className="flex items-center gap-2 min-w-0">
            <span id={compareHintId} className="text-[10px] text-muted-foreground truncate" aria-live="polite">
              {compareHint}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[10px] shrink-0"
              disabled={!canCompare}
              aria-describedby={compareHintId}
              onClick={() => setCompareOpen(true)}
            >
              <GitCompare size={11} className="mr-1" />
              Compare selected
            </Button>
          </div>
        )}
      </div>

      {isLoading && (
        <>
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
        </>
      )}

      {isError && <p className="px-1.5 py-1 text-xs text-muted-foreground">Failed to load run history.</p>}

      {!isLoading && !isError && runs?.length === 0 && (
        <p className="px-1.5 py-1 text-xs text-muted-foreground">No past runs recorded yet.</p>
      )}

      {!isLoading && !isError && runs && runs.length > 0 && (
        <>
          <FlakyAssertionsBanner runs={runs} />
          <div className="flex flex-col gap-1">
            {runs.map((run) => (
              <ScenarioRunHistoryRow
                key={run.id}
                run={run}
                suiteName={suiteName}
                skippedStepIds={skippedStepIds}
                selected={selectedRunIds.includes(run.id)}
                selectionDisabledReason={selectionDisabledReason(run.id)}
                onToggleSelect={() => toggleSelect(run.id)}
                canReRunFailedSteps={canReRunFailedSteps}
                planReRun={planReRun}
                planFromStep={planFromStep}
                isRunning={isRunning}
                onReRunFailedSteps={onReRunFailedSteps}
                isSecretKey={isSecretKey}
              />
            ))}
          </div>
        </>
      )}

      {runA && runB && (
        <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
          <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto" maximizable defaultMaximized>
            <DialogHeader>
              <DialogTitle className="text-sm font-medium font-mono">Compare runs</DialogTitle>
            </DialogHeader>
            <RunComparisonView runA={runA} runB={runB} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
