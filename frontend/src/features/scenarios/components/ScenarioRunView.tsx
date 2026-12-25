import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Play, RotateCcw, AlertTriangle, Pencil, Square, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MethodBadge } from '@/components/MethodBadge'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { levelRank } from '@/lib/sakuga/registry'
import type { AnimeLevel } from '@/lib/sakuga/setting'
import { useRunScenarioSuite } from '@/hooks/useRunScenarioSuite'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useProductionRunGuard } from '@/hooks/useProductionRunGuard'
import { useRevealRunNotice } from '@/hooks/useRevealRunNotice'
import { useWorkflowUrlContext } from '@/hooks/useWorkflowBaseUrls'
import { ScenarioStepRunView } from '@/features/scenarios/components/ScenarioStepRunView'
import { RunAsMenu } from '@/features/scenarios/components/RunAsMenu'
import { stepHasRules } from '@/lib/threadTone'
import { redactedStepFields } from '@/lib/redactedPlaceholderFields'
import { RedactedStepsNote } from '@/features/scenarios/components/RedactedStepsNote'
import { stepIdsToReplay, stepIdsFromStep } from '@/lib/scenarioReRunPlan'
import { ThreadVariableChip } from '@/features/scenarios/components/ThreadVariableChip'
import { StepRuleSummary } from '@/features/scenarios/components/StepRuleSummary'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { ScenarioRunHistorySection } from '@/features/scenarios/components/ScenarioRunHistorySection'
import { RunVerdictBar } from '@/features/scenarios/components/RunVerdictBar'
import { computeRunOutcome, countStepsWithFailedAssertions, type ScenarioRunOutcome } from '@/lib/scenarioRunOutcome'
import { summarizeRun } from '@/lib/stepRunVerdict'
import { hasUnsavedSuiteChanges, resolvedStepUrl, withSavedFileNames } from '@/lib/stepDraft'
import { firstStepMissingFile } from '@/lib/stepFileRows'
import { personalExtractKeys } from '@/lib/scenarioVariables'
import { createRunRedactionCache, isSecretThreadVariable, redactRunForHistory } from '@/lib/scenarioRunRedaction'
import { finishEffect } from '@/lib/scenarioFinishEffect'
import { stepSendsNoLogin } from '@/lib/stepSendsNoLogin'
import { canEditProject } from '@/lib/permissions'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { useInheritedAuthResolver } from '@/hooks/useInheritedAuth'
import { runAsAppliesTo } from '@/lib/authAreas'
import { normalizeHeaderKey } from '@/lib/headerDedupe'
import { BASE_URL_VARIABLE_HINT } from '@/features/request/components/variableChips'
import type { ScenarioRunStatus, ScenarioStep, ScenarioStepRun, ScenarioSuite } from '@/types/scenario'

interface ScenarioRunViewProps {
  suite: ScenarioSuite
}

const OUTCOME_ANNOUNCEMENT: Record<ScenarioRunOutcome, string> = {
  passed: 'passed',
  assertions_failed: 'assertions failed',
  run_error: 'run error',
  no_assertions: 'no assertions checked',
}

/** Unresolved keys come back bare for `{{var}}`, and pre-bracketed for path params (`:id`,
 * `{id}`) — restore the syntax the user actually typed so the warning reads as written. */
function formatUnresolvedKey(key: string): string {
  return key.startsWith(':') || key.startsWith('{') ? key : `{{${key}}}`
}

/** A step whose every thread is over, answered or not. */
function isStepOver(step: ScenarioStepRun): boolean {
  return step.threads.length > 0 && step.threads.every((thread) => thread.status === 'success' || thread.status === 'error')
}

/**
 * A step has fully landed only once it has threads and every thread reached a real response
 * (`success`/`error` with a non-zero status). A status-0 thread (Stop's "Request cancelled", a
 * timeout, a network error) means the step never finished, so it never charges or counts.
 */
function isStepFinished(step: ScenarioStepRun): boolean {
  return isStepOver(step) && step.threads.every((thread) => thread.responseStatus !== 0)
}

/** How many of a run's steps have fully landed — one per step, never per thread, so a 50-thread step charges once. */
function finishedStepCount(steps: ScenarioStepRun[]): number {
  return steps.filter(isStepFinished).length
}

/**
 * The steps the step combo can already judge, answered or not: over, and, when the step has rules,
 * with their results recorded (they land after the last thread, so judging earlier would call a
 * failing step a pass).
 */
function judgeableStepIds(steps: ScenarioStepRun[], suiteSteps: ScenarioStep[]): Set<string> {
  const ruled = new Set(suiteSteps.filter((step) => stepHasRules(step.assertions)).map((step) => step.id))
  return new Set(
    steps
      .filter((step) => isStepOver(step) && (!ruled.has(step.stepId) || step.assertionResults || !isStepFinished(step)))
      .map((step) => step.stepId),
  )
}

/** Both badges and their effects appear from Bold up, each behind its own Tune it switch (plan §3.2). */
function counterShown(level: AnimeLevel, switchedOn: boolean): boolean {
  return switchedOn && level !== 'off' && levelRank(level) >= levelRank('bold')
}

/** How long a finished run's combo badge stays before it fades, and how long each badge fades. */
const COMBO_HOLD_PASS_MS = 2500
const COMBO_HOLD_FAIL_MS = 400
const COMBO_FADE_MS = 300
const STREAK_FADE_MS = 600

const NO_COMBO = { suiteId: '', n: 0, fading: false }

export function ScenarioRunView({ suite }: ScenarioRunViewProps) {
  const [runAsLoginId, setRunAsLoginId] = useState<string | null>(null)
  const { data: authAreasForRunAs } = useAuthAreas(suite.project_id)
  const runAsLoginNames = useMemo(
    () => new Map((authAreasForRunAs ?? []).flatMap((area) => area.logins.map((login) => [login.id, login.name] as const))),
    [authAreasForRunAs],
  )
  const effectiveRunAs = runAsLoginId && runAsLoginNames.has(runAsLoginId) ? runAsLoginId : null
  const {
    execute,
    cancel,
    executeFailedSteps,
    unresolvedForSteps,
    hasExtractRules,
    reset,
    run,
    isRunning,
    unresolvedVariables,
    enabledSteps,
    skippedExtractors,
    secretKeys,
    loginToken,
  } = useRunScenarioSuite(suite, effectiveRunAs)
  const focusVariablesPanelOnKey = useUIStore((s) => s.focusVariablesPanelOnKey)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  // WF-01 — Run fires the saved workflow, so edits still sitting in the Edit view would
  // silently not be part of it. Same comparison as the tab's unsaved dot, except that a newly
  // picked file's name doesn't count here: the Run already sends that file.
  const editDraftForm = useUIStore((s) => s.scenarioDrafts[suite.id]?.form)
  const hasUnsavedEdits = useMemo(
    () => (editDraftForm ? hasUnsavedSuiteChanges(withSavedFileNames(editDraftForm, suite), suite) : false),
    [editDraftForm, suite],
  )

  function handleFocusVariable(key: string) {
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
  const isSecretKey = useSecretKeyTest(suite.project_id)
  // Project default headers for the "No login" marker (F1 in UX-workflow-shared-literal-token review).
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(suite.project_id)
  // WF-ANY-01 — a member who may not edit the project saves env/project extractions to their
  // own override (see `useUpsertEnvironmentVariable`); the variable summary marks those.
  const { data: projects } = useProjectList()
  const suiteProject = projects?.find((p) => p.id === suite.project_id)
  const personalKeys = useMemo(
    () => personalExtractKeys(suite.steps, !suiteProject || canEditProject(suiteProject), governingEnvironment != null),
    [suite.steps, suiteProject, governingEnvironment],
  )
  // Values used as a credential (`secretKeys`) are masked, each with its own reveal
  // (UX-workflow-secrets-in-run-history).
  // Bodies, URLs and messages show the same masked copy History saves, revealed per thread. The
  // cache reuses every step the store didn't replace, so a thread result re-masks only its step.
  const [redactionCache] = useState(createRunRedactionCache)
  const resultsRef = useRef<HTMLDivElement>(null)
  const stopRef = useRef<HTMLButtonElement>(null)
  const verdictRef = useRef<HTMLDivElement>(null)
  // The suite, run status, finished-step count and judged steps seen on the previous render: the
  // charge, the counters and the finish fire on a transition, and the suite id keeps a switch from
  // replaying an earlier run. Seeded on first render so reopening a finished run (or a remount)
  // plays and counts nothing.
  const previous = useRef<{ suiteId: string; status: ScenarioRunStatus | undefined; finished: number; judged: Set<string> }>({
    suiteId: suite.id,
    status: run?.status,
    finished: finishedStepCount(run?.steps ?? []),
    judged: judgeableStepIds(run?.steps ?? [], suite.steps),
  })
  // The step combo lives inside one run: its count, whether it already broke, and whether a step
  // ended with no answer (which stops it).
  const comboRun = useRef({ n: 0, broke: false, stopped: false })
  // The green streak as the effect below last saw it: the run hook counts it when a run finishes
  // (even with this view closed), so the effect needs the value from before to show a break.
  const streakSeen = useRef(useUIStore.getState().greenStreaks[suite.id] ?? 0)
  const comboRef = useRef<HTMLSpanElement>(null)
  const streakRef = useRef<HTMLSpanElement>(null)
  const [combo, setCombo] = useState(NO_COMBO)
  const [brokenStreak, setBrokenStreak] = useState({ suiteId: '', n: 0 })

  /* eslint-disable react-hooks/set-state-in-effect -- the badges follow the same run transition that plays the effects; every update sits behind a transition, so it can't loop */
  useEffect(() => {
    const before = previous.current
    const steps = run?.steps ?? []
    const finished = finishedStepCount(steps)
    const judged = judgeableStepIds(steps, suite.steps)
    // Overwritten on every run, before any early return, so a reopen after a remount never replays.
    previous.current = { suiteId: suite.id, status: run?.status, finished, judged }
    // The streak as this effect last saw it, read before it is overwritten: a run that just failed
    // was counted already, so the old value is what the broken badge shows.
    const streak = useUIStore.getState().greenStreaks[suite.id] ?? 0
    const seenStreak = streakSeen.current
    streakSeen.current = streak
    const started = before.status !== 'running' && run?.status === 'running'
    if (before.suiteId !== suite.id || started) {
      comboRun.current = { n: 0, broke: false, stopped: false }
      setCombo(NO_COMBO)
      setBrokenStreak({ suiteId: '', n: 0 })
      return
    }
    // Everything below happens only while the previous render's run was running (the current one
    // may still be running, or done).
    if (before.status !== 'running') return
    // One charge per render in which this suite's finished-step count grew. Never per thread.
    if (finished > before.finished) void playEffect(stopRef.current, 'run-charge')

    const { animeLevel, animeTune } = useUIStore.getState()
    const comboShown = counterShown(animeLevel, animeTune.stepCombo)
    // Each newly judged step in run order, even several in one render.
    steps.forEach((step, index) => {
      const count = comboRun.current
      if (count.stopped || !judged.has(step.stepId) || before.judged.has(step.stepId)) return
      if (!isStepFinished(step)) {
        count.stopped = true
        return
      }
      const verdict = finishEffect([{ ...step, blocking: true }])
      const card = resultsRef.current?.children[index] ?? null
      if (verdict === 'run-pass') {
        count.n += 1
        setCombo({ suiteId: suite.id, n: count.n, fading: false })
        if (comboShown) void playEffect(comboRef.current, 'step-combo', { n: count.n, step: card })
      } else if (verdict === 'run-fail') {
        // Only the run's first failing step can break the combo, whether or not it was long enough to.
        if (comboShown && count.n >= 2 && !count.broke) {
          void playEffect(comboRef.current, 'step-combo-break', { n: count.n, step: card })
        }
        count.broke = true
        count.n = 0
        setCombo(NO_COMBO)
      }
    })

    // The finish fires once, on the running → done transition; a status-0 thread or a run error
    // silences it inside finishEffect. The run hook already counted the green streak when the run
    // finished (`countGreenStreak`), so this only plays the badge's effect from the old value.
    if (run?.status !== 'done') return
    const effect = finishEffect(steps)
    if (!effect) return
    void playEffect(verdictRef.current, effect)
    const streakShown = counterShown(animeLevel, animeTune.greenStreak)
    if (effect === 'run-pass') {
      if (streakShown) void playEffect(streakRef.current, 'streak-up', { n: streak })
    } else if (seenStreak >= 1) {
      setBrokenStreak({ suiteId: suite.id, n: seenStreak })
      if (streakShown) void playEffect(streakRef.current, 'streak-break')
    }
  }, [run, suite.id, suite.steps])
  /* eslint-enable react-hooks/set-state-in-effect */

  const showCombo = useUIStore((s) => counterShown(s.animeLevel, s.animeTune.stepCombo))
  const showStreak = useUIStore((s) => counterShown(s.animeLevel, s.animeTune.greenStreak))
  const greenStreak = useUIStore((s) => s.greenStreaks[suite.id] ?? 0)
  const comboCount = combo.suiteId === suite.id && run && run.status !== 'blocked' ? combo.n : 0
  const fadingStreak = brokenStreak.suiteId === suite.id ? brokenStreak.n : 0
  // A finished run's combo badge holds, fades and goes: longer after a pass.
  const comboHoldMs =
    comboCount > 0 && run?.status === 'done'
      ? finishEffect(run.steps) === 'run-pass'
        ? COMBO_HOLD_PASS_MS
        : COMBO_HOLD_FAIL_MS
      : null
  useEffect(() => {
    if (comboHoldMs === null) return
    const fade = setTimeout(() => setCombo((c) => ({ ...c, fading: true })), comboHoldMs)
    const drop = setTimeout(() => setCombo(NO_COMBO), comboHoldMs + COMBO_FADE_MS)
    return () => {
      clearTimeout(fade)
      clearTimeout(drop)
    }
  }, [comboHoldMs])
  useEffect(() => {
    if (brokenStreak.n === 0) return
    const drop = setTimeout(() => setBrokenStreak({ suiteId: '', n: 0 }), STREAK_FADE_MS)
    return () => clearTimeout(drop)
  }, [brokenStreak])
  // A missing-file block is read live, like the unresolved one: the file may have been picked in Edit
  // since the Run was blocked.
  const blockReason =
    run?.status !== 'blocked'
      ? undefined
      : run.missingFile
        ? (firstStepMissingFile(suite.steps, enabledSteps) ?? undefined)
        : run.blockReason
  const runSummary = run && run.status === 'done' ? summarizeRun(run.steps) : null
  const maskedSteps = useMemo(
    () =>
      run && run.status !== 'blocked'
        ? redactRunForHistory(run.steps, run.threadVariables, secretKeys, run.sentCredentials ?? [], redactionCache, isSecretKey).steps
        : [],
    [run, secretKeys, redactionCache, isSecretKey],
  )
  // A step's relative URL as this run will send it (UX-workflow-step-host-frozen).
  const urlContext = useWorkflowUrlContext(suite.project_id)

  // Every Run against a production-like environment asks first, once per login session
  // (UX-env-prod-send-unguarded) — the Run button, the Run shortcut and re-run failed steps.
  // A run (or re-run) that unresolved values will block sends nothing, so it isn't asked about.
  const { guard: guardProductionRun, dialog: productionRunDialog } = useProductionRunGuard(suite.project_id)
  // A step field History or an Example masked and the step still holds as `[redacted]` would go out as
  // that text: Run and Re-run failed steps pause and say which, with Run anyway
  // (UX-workflow-redacted-placeholder, UX-workflow-rerun-failed-redacted-check). `stepIds` is the
  // re-run's steps, or null for a whole Run.
  const [redactedPause, setRedactedPause] = useState<{ stepIds: string[] | null } | null>(null)
  // Numbered by place in the whole Workflow (skipped steps count), like the step plan and Edit. Only the
  // steps that will send are checked: the enabled ones, narrowed to a re-run's own steps.
  const redactedFieldsOfSteps = (stepIds: string[] | null) => {
    const sending = new Set(enabledSteps.map((step) => step.id))
    const wanted = stepIds ? new Set(stepIds) : null
    return redactedStepFields(suite.steps, new Set([...sending].filter((id) => !wanted || wanted.has(id))))
  }
  const redactedFields = redactedPause ? redactedFieldsOfSteps(redactedPause.stepIds) : []
  const runButtonRef = useRef<HTMLButtonElement>(null)
  const { noteRef, bannerRef, arm: armReveal, disarm: disarmReveal } = useRevealRunNotice(run)
  function runChecked() {
    setRedactedPause(null)
    guardProductionRun({ kind: 'run' }, () => {
      void execute()
      void playEffect(runButtonRef.current, 'run-start')
    })
  }
  /** Stop cancels the run; its effect lands on the step being stopped, else on the button. */
  function stopRun() {
    const index = run?.steps.findIndex((step) => !isStepOver(step)) ?? -1
    const target = resultsRef.current?.children[index] ?? stopRef.current
    cancel()
    void playEffect(target, 'run-stop')
  }
  function runAll() {
    disarmReveal()
    // A missing file blocks like an unresolved variable: nothing to confirm, as nothing is sent.
    if (unresolvedVariables.length > 0 || firstStepMissingFile(suite.steps, enabledSteps)) {
      setRedactedPause(null)
      void execute()
      return
    }
    if (redactedFieldsOfSteps(null).length > 0) {
      setRedactedPause({ stepIds: null })
      return
    }
    runChecked()
  }
  function reRunChecked(stepIds: string[]) {
    setRedactedPause(null)
    guardProductionRun({ kind: 'run' }, () => void executeFailedSteps(stepIds))
  }
  function reRunFailedSteps(stepIds: string[]) {
    // Only steps that still run: a failed step since set to Skip in runs is left out, and with
    // none left there is nothing to send or to confirm.
    const enabledIds = new Set(enabledSteps.map((step) => step.id))
    if (!stepIds.some((id) => enabledIds.has(id))) return
    armReveal()
    if (unresolvedForSteps(stepIds).length > 0 || firstStepMissingFile(suite.steps, enabledSteps.filter((step) => stepIds.includes(step.id)))) {
      setRedactedPause(null)
      void executeFailedSteps(stepIds)
      return
    }
    if (redactedFieldsOfSteps(stepIds).length > 0) {
      setRedactedPause({ stepIds })
      return
    }
    reRunChecked(stepIds)
  }

  // Names a Matches-schema rule's Resource in the step rule summaries; until the list loads
  // (or for a Resource since deleted) the summary says "its linked schema" instead.
  const { data: resources } = useResourceList(suite.project_id)
  // A step that runs as a picked login (ADR 039 §7) says so in the plan.
  const { data: authAreas } = useAuthAreas(suite.project_id)
  const loginNames = useMemo(
    () => new Map((authAreas ?? []).flatMap((area) => area.logins.map((login) => [login.id, login.name] as const))),
    [authAreas],
  )
  const loginCount = (authAreas ?? []).reduce((n, area) => n + area.logins.length, 0)
  const resolveInherited = useInheritedAuthResolver(suite.project_id)
  /** The login an Inherit step sends, once the project has several: the one picked in Run as, else
   *  the active one (`active`), unless the step has its own Authorization header. */
  const stepLogin = (step: ScenarioStep): { name: string; active: boolean } | null => {
    if (step.auth_type !== 'inherit' || loginCount < 2) return null
    if (Object.keys(step.headers ?? {}).some((key) => normalizeHeaderKey(key) === 'authorization')) return null
    const pickedId = step.auth_login_id ?? (runAsAppliesTo(resolveInherited(step.endpoint_id), effectiveRunAs) ? effectiveRunAs : null)
    const pinned = pickedId ? loginNames.get(pickedId) : undefined
    const login = pinned ? resolveInherited(step.endpoint_id, pickedId).login : resolveInherited(step.endpoint_id).login
    if (!login || login.auth_type === 'none') return null
    return { name: login.name, active: !pinned }
  }
  const resourceNames = useMemo(() => new Map((resources ?? []).map((r) => [r.id, r.name])), [resources])
  const resourceName = useCallback((resourceId: string) => resourceNames.get(resourceId), [resourceNames])
  const suiteStepsById = useMemo(() => new Map(suite.steps.map((step) => [step.id, step])), [suite.steps])
  // The first step whose every thread got a 401 while it sent Login Token Automation's token gets
  // the Refresh token prompt (UX-workflow-login-automation-ignored) — once, not under every step.
  const tokenRejectedStepId = useMemo(
    () =>
      run && run.status !== 'blocked'
        ? run.steps.find(
            (step) =>
              loginToken.stepIds.has(step.stepId) &&
              step.threads.length > 0 &&
              step.threads.every((thread) => thread.responseStatus === 401),
          )?.stepId
        : undefined,
    [run, loginToken.stepIds],
  )

  // Totals across every step's *effective* concurrency — the suite-level thread count alone
  // understated a run whose racing step overrides it (e.g. "1 thread" for a 50-thread race).
  // A skipped step sends nothing, so it isn't counted (UX-workflow-postman-runner-parity).
  const totalRequests = enabledSteps.reduce((sum, step) => sum + (step.thread_count ?? suite.thread_count), 0)
  const peakThreads = enabledSteps.reduce((peak, step) => Math.max(peak, step.thread_count ?? suite.thread_count), 0)
  const skippedCount = suite.steps.length - enabledSteps.length
  const skippedStepIds = useMemo(
    () => new Set(suite.steps.filter((step) => step.enabled === false).map((step) => step.id)),
    [suite.steps],
  )
  // Unresolved because the only step that would set it is skipped: say so, so turning the step
  // back on is the obvious fix (UX-workflow-postman-runner-parity).
  const skippedSources = unresolvedVariables.flatMap((key) => {
    const source = skippedExtractors.get(key)
    return source ? [{ key, ...source }] : []
  })
  const skippedSourceNote = skippedSources.length > 0 && (
    <p className="text-xs text-amber-700 dark:text-amber-400">
      {skippedSources.map(({ key, index, label }, i) => (
        <span key={key}>
          {i > 0 && ' '}
          <span className="font-mono">{formatUnresolvedKey(key)}</span> is set only by skipped step {index + 1} ({label}).
        </span>
      ))}{' '}
      Turn it back on in Edit to run it.
    </p>
  )

  // Ctrl/Cmd+Shift+R "run active suite" shortcut — ScenarioSuitePanel bumps this counter and
  // opens/activates this suite's tab in Run view; this view auto-runs once per distinct
  // trigger value, scoped to whichever suite is currently `runScenarioSuiteTargetId` (mirrors the
  // old `autoRunSignal` prop threaded down from the dialog, now read directly from the store
  // since ScenarioRunView is mounted by WorkspacePage's tab-content switch, not by the sidebar
  // component that owns the trigger).
  // Run's latest closure, read by the trigger effect below (which must not re-fire when it changes).
  const runAllRef = useRef(runAll)
  useEffect(() => {
    runAllRef.current = runAll
  })
  const runActiveScenarioSuiteTrigger = useUIStore((s) => s.runActiveScenarioSuiteTrigger)
  const runScenarioSuiteTargetId = useUIStore((s) => s.runScenarioSuiteTargetId)
  useEffect(() => {
    if (runScenarioSuiteTargetId !== suite.id) return
    // The handled value lives in the store: this view unmounts on every Run/Edit switch, and
    // a component ref would come back empty and replay the old trigger as an unasked-for run.
    const { handledRunActiveScenarioSuiteTrigger, markRunActiveScenarioSuiteTriggerHandled } = useUIStore.getState()
    if (runActiveScenarioSuiteTrigger === 0 || runActiveScenarioSuiteTrigger === handledRunActiveScenarioSuiteTrigger) return
    markRunActiveScenarioSuiteTriggerHandled(runActiveScenarioSuiteTrigger)
    // Same guard as the disabled Run button: a suite with no steps (or only skipped ones) has nothing to fire.
    if (enabledSteps.length === 0) return
    runAllRef.current()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- enabledSteps is read once per trigger: only the trigger/active-suite pair should re-fire this
  }, [runActiveScenarioSuiteTrigger, runScenarioSuiteTargetId, suite.id])

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4">
      {/* Screen-reader status: the Running…/outcome changes are otherwise purely visual. */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {isRunning
          ? 'Running workflow'
          : run?.status === 'done'
            ? `Run finished: ${OUTCOME_ANNOUNCEMENT[computeRunOutcome(run.steps, false)]}`
            : run?.status === 'blocked'
              ? blockReason
                ? `Nothing was sent: ${blockReason}`
                : unresolvedVariables.length > 0
                  ? 'Nothing was sent: unresolved values are blocking the run'
                  : ''
              : ''}
      </span>
      <div className="mb-4 flex flex-col gap-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-sm font-medium font-mono">{suite.name}</span>
          <span
            className={cn(
              'shrink-0 rounded-sm border px-1 text-[10px]',
              governingEnvironment
                ? 'border-border text-muted-foreground'
                : 'border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400',
            )}
            title="The environment this workflow runs in"
          >
            <span className="sr-only">Environment: </span>
            {governingEnvironment ? governingEnvironment.name : 'No environment active'}
          </span>
        </div>
        {/* UX-workflow-run-intent-hidden — what this run is meant to prove, before and after it runs. */}
        {suite.description?.trim() && (
          <p className="max-w-2xl text-xs text-muted-foreground whitespace-pre-line">{suite.description.trim()}</p>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            {suite.steps.length} step{suite.steps.length === 1 ? '' : 's'}
            {skippedCount > 0 && <> · {skippedCount} skipped</>}
            {suite.steps.length > 0 && (
              <>
                {' '}· {totalRequests} request{totalRequests === 1 ? '' : 's'} · peak {peakThreads} thread
                {peakThreads === 1 ? '' : 's'}
              </>
            )}
          </span>
          <div className="flex items-center gap-2">
            {/* The two quality counters. Each live region is mounted before it has anything to say, so
                a new number is announced once; its fixed minimum box is what the effects aim at. */}
            {showCombo && (
              <span ref={comboRef} aria-live="polite" className="inline-flex h-5 min-w-4 items-center">
                {comboCount > 0 && (
                  <span
                    className={cn(
                      'rounded-sm border border-border px-1 text-[10px] font-semibold text-foreground transition-opacity duration-300',
                      combo.fading && 'opacity-0',
                    )}
                  >
                    STEP COMBO ×{comboCount}
                  </span>
                )}
              </span>
            )}
            {showStreak && (
              <span ref={streakRef} aria-live="polite" className="inline-flex h-5 min-w-4 items-center">
                {(greenStreak > 0 || fadingStreak > 0) && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 text-[10px] font-medium text-green-700 dark:text-green-400 transition-opacity duration-[600ms]',
                      greenStreak === 0 && 'opacity-0',
                    )}
                  >
                    <Check size={12} aria-hidden="true" />
                    Green streak {greenStreak || fadingStreak}
                  </span>
                )}
              </span>
            )}
            {(run?.status === 'done' || run?.status === 'blocked') && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={reset}>
                <RotateCcw size={12} className="mr-1" />
                Clear
              </Button>
            )}
            {loginCount > 1 && (
              <RunAsMenu areas={authAreas ?? []} value={effectiveRunAs} onChange={setRunAsLoginId} disabled={isRunning} />
            )}
            {isRunning ? (
              <Button ref={stopRef} size="sm" variant="outline" className="h-7 px-3 text-xs" onClick={stopRun} aria-label="Stop run">
                <Square size={10} className="mr-1 fill-current" aria-hidden="true" />
                Stop
              </Button>
            ) : (
              <Button
                ref={runButtonRef}
                size="sm"
                className="h-7 px-3 text-xs"
                onClick={runAll}
                disabled={enabledSteps.length === 0}
              >
                <Play size={11} className="mr-1" />
                Run
              </Button>
            )}
          </div>
        </div>

        {run?.status === 'done' && (
          <div ref={verdictRef}>
            <RunVerdictBar
              outcome={computeRunOutcome(run.steps, false)}
              additionalAssertionFailureCount={countStepsWithFailedAssertions(run.steps)}
              failed={runSummary!.failed}
              total={runSummary!.total}
              durationMs={runSummary!.durationMs}
              onJump={() => {
                const el = resultsRef.current?.querySelector('[data-run-failure="true"]') as HTMLElement | null
                if (el) {
                  el.scrollIntoView({ block: 'center' })
                  el.focus()
                }
              }}
            />
          </div>
        )}

        {/* The full plan, not only the steps that override concurrency — listing just the
            overrides under "8 steps" read as a truncated, stale list. A step's own override says
            "(own)" in words and is set in weight (DESIGN.md: never a colored side-border; A11Y-07:
            never weight or a hover title alone); inherited values stay muted. Replaced by the live per-step results once a run is showing. */}
        {(!run || run.status === 'blocked') && suite.steps.length > 0 && (
          <ol className="flex flex-col max-w-2xl" aria-label="Step plan">
            {suite.steps.map((step, index) => {
              const threads = step.thread_count ?? suite.thread_count
              const delay = step.delay_ms ?? suite.delay_ms
              const stepUrl = resolvedStepUrl(step.url, urlContext)
              // Greyed and labelled, not removed, so the plan still reads in the workflow's order.
              const skipped = step.enabled === false
              return (
                <li key={step.id} className="flex flex-col pb-1">
                  <div className="h-6 flex items-center gap-2 min-w-0">
                    <span className="w-4 shrink-0 text-right text-[10px] font-mono text-muted-foreground">{index + 1}</span>
                    <MethodBadge method={step.method} className="w-12 text-[10px]" />
                    <span
                      className={cn('min-w-0 truncate text-xs', skipped ? 'text-muted-foreground line-through' : 'text-foreground/90')}
                      title={step.label}
                    >
                      {step.label}
                    </span>
                    {skipped && (
                      <span
                        className="shrink-0 rounded-sm border border-border px-1 text-[10px] text-muted-foreground"
                        title="Skip in runs is on: Run leaves this step out and sends nothing for it."
                      >
                        skipped
                      </span>
                    )}
                    {stepLogin(step) && (
                      <span
                        className="max-w-28 shrink-0 truncate rounded-sm border border-border px-1 text-[10px] text-muted-foreground"
                        title={
                          stepLogin(step)?.active
                            ? `This step sends your active login, ${stepLogin(step)?.name}. Pick another in the step's Run as.`
                            : `Run as ${stepLogin(step)?.name}: this step sends that login, whichever one is active.`
                        }
                      >
                        as {stepLogin(step)?.name}{stepLogin(step)?.active ? ' (active)' : ''}
                      </span>
                    )}
                    {step.detached_from && (
                      <span
                        className="shrink-0 rounded-sm border border-border px-1 text-[10px] text-muted-foreground"
                        title={`Its endpoint ${step.detached_from} was deleted by sync; this step sends its own request.`}
                      >
                        detached
                      </span>
                    )}
                    {/* The URL this run sends to, resolved for the selected environment (UX-workflow-step-host-frozen). */}
                    <span className="flex-1 min-w-0 truncate text-[10px] font-mono text-muted-foreground" title={stepUrl}>
                      {stepUrl}
                    </span>
                    {(threads > 1 || step.thread_count !== null) && (
                      <span
                        className={cn(
                          'shrink-0 text-[10px] font-mono',
                          step.thread_count !== null ? 'font-semibold text-foreground' : 'text-muted-foreground',
                        )}
                        title={step.thread_count !== null ? "This step's own thread count" : 'Inherits the workflow thread count'}
                      >
                        ×{threads}
                        {step.thread_count !== null && ' (own)'}
                      </span>
                    )}
                    {(delay > 0 || step.delay_ms !== null) && (
                      <span
                        className={cn(
                          'w-28 shrink-0 whitespace-nowrap text-right text-[10px] font-mono',
                          step.delay_ms !== null ? 'font-semibold text-foreground' : 'text-muted-foreground',
                        )}
                        title={step.delay_ms !== null ? "This step's own delay" : 'Inherits the workflow delay'}
                      >
                        delay {delay}ms
                        {step.delay_ms !== null && ' (own)'}
                      </span>
                    )}
                  </div>
                  <StepRuleSummary
                    assertions={step.assertions}
                    threadCount={threads}
                    resourceName={resourceName}
                    className="pl-6"
                  />
                </li>
              )
            })}
          </ol>
        )}

        {hasUnsavedEdits && !isRunning && (
          <div className="flex items-center gap-2 flex-wrap">
            <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>This workflow has unsaved edits. Run sends the saved version — save in Edit to run your changes.</span>
            </p>
            <Button variant="outline" size="xs" onClick={() => setScenarioTabViewMode(suite.id, 'edit')}>
              <Pencil />
              Open Edit
            </Button>
          </div>
        )}

        {/* Pre-flight, before a click: the same live `unresolvedVariables` the Run button would
            block on, surfaced up front instead of only after firing. */}
        {!run && unresolvedVariables.length > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            <span>
              Run will be blocked until {unresolvedVariables.length === 1 ? 'this resolves' : 'these resolve'}:{' '}
              <span className="font-mono" title={unresolvedVariables.includes('baseUrl') ? BASE_URL_VARIABLE_HINT : undefined}>{unresolvedVariables.map(formatUnresolvedKey).join(', ')}</span>
            </span>
          </p>
        )}
        {!run && skippedSourceNote}

        {redactedFields.length > 0 && !isRunning && (
          <RedactedStepsNote
            rootRef={noteRef}
            fields={redactedFields}
            onOpenEdit={() => setScenarioTabViewMode(suite.id, 'edit')}
            onRunAnyway={() => (redactedPause?.stepIds ? reRunChecked(redactedPause.stepIds) : runChecked())}
          />
        )}

        {!run && suite.steps.length > 0 && enabledSteps.length === 0 && (
          <div className="flex items-center gap-2">
            <p className="text-xs text-muted-foreground">Every step is skipped, so Run has nothing to send. Turn a step back on in Edit.</p>
            <Button variant="outline" size="xs" onClick={() => setScenarioTabViewMode(suite.id, 'edit')}>
              <Pencil />
              Edit steps
            </Button>
          </div>
        )}

        {/* Run is disabled with no steps, so the hint points at where steps come from
            instead of at the button (2026-10-05 UX audit UX-workflow-empty-run-copy). Every
            member may edit a Workflow (ADR 025), so every member gets the Edit action. */}
        {!run && suite.steps.length === 0 && (
          <div className="flex items-center gap-2">
            <p className="text-xs text-muted-foreground">No steps yet. Add endpoints as steps in Edit.</p>
            <Button variant="outline" size="xs" onClick={() => setScenarioTabViewMode(suite.id, 'edit')}>
              <Pencil />
              Edit steps
            </Button>
          </div>
        )}

        {enabledSteps.length > 0 &&
          ((!run && unresolvedVariables.length === 0) || (run?.status === 'blocked' && !blockReason && unresolvedVariables.length === 0)) && (
          <p className="text-xs text-muted-foreground">
            Click Run to fire this workflow's steps in order.
          </p>
        )}

        {run?.status === 'blocked' && blockReason && (
          <div ref={bannerRef} className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />
            <p className="text-xs text-red-700 dark:text-red-400">
              Run blocked — {blockReason}. No requests were sent.
            </p>
            {/* The file is picked on the step, so a missing one is one click from the picker. */}
            {run.missingFile && (
              <Button variant="outline" size="xs" className="shrink-0" onClick={() => setScenarioTabViewMode(suite.id, 'edit')}>
                <Pencil />
                Open Edit
              </Button>
            )}
          </div>
        )}

        {run?.status === 'blocked' && !blockReason && unresolvedVariables.length > 0 && (
          <div ref={bannerRef} className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />
            <p className="text-xs text-red-700 dark:text-red-400">
              Run blocked — {unresolvedVariables.length} unresolved variable
              {unresolvedVariables.length === 1 ? '' : 's'}:{' '}
              {unresolvedVariables.map((key, i) => (
                <span key={key}>
                  {i > 0 && ', '}
                  {key.startsWith(':') ? (
                    <button
                      type="button"
                      className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
                      onClick={() => setScenarioTabViewMode(suite.id, 'edit')}
                      title={`Open the Edit tab to set ${key} in the step's Path Params`}
                    >
                      {key}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
                      onClick={() => handleFocusVariable(key)}
                      title={`Open the Variables panel to define ${formatUnresolvedKey(key)}`}
                    >
                      {formatUnresolvedKey(key)}
                    </button>
                  )}
                </span>
              ))}
              . Select an environment that defines{' '}
              {unresolvedVariables.length === 1 ? 'it' : 'them'}, or run a setup step
              first. No requests were sent.
            </p>
          </div>
        )}
        {run?.status === 'blocked' && !blockReason && skippedSourceNote}

        {run && run.status !== 'blocked' && Object.keys(run.threadVariables).length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Shared Thread Variables
            </span>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(run.threadVariables).map(([key, value]) => (
                <ThreadVariableChip
                  key={key}
                  name={key}
                  value={value}
                  secret={isSecretThreadVariable(key, secretKeys, isSecretKey)}
                  personal={personalKeys.has(key)}
                />
              ))}
            </div>
          </div>
        )}

        {run && run.status !== 'blocked' && (
          <div ref={resultsRef} className="flex flex-col gap-3">
            {run.steps.map((step, index) => {
              const suiteStep = suiteStepsById.get(step.stepId)
              const noLogin = !!suiteStep &&
                step.stepId !== tokenRejectedStepId &&
                !loginToken.stepIds.has(step.stepId) &&
                stepSendsNoLogin(
                  suiteStep,
                  resolveInherited(suiteStep.endpoint_id, suiteStep.auth_type === 'inherit' ? suiteStep.auth_login_id : null),
                  projectDefaultHeaders,
                )
              return (
                <ScenarioStepRunView
                  key={step.stepId}
                  step={step}
                  maskedStep={maskedSteps[index]}
                  workflowName={suite.name}
                  environmentName={run.environmentName}
                  index={index}
                  showRuleSummary={!!suiteStep}
                  assertions={suiteStep?.assertions}
                  resourceName={resourceName}
                  tokenRejected={step.stepId === tokenRejectedStepId}
                  onRefreshToken={loginToken.refresh}
                  isRefreshingToken={loginToken.isRefreshing}
                  noLogin={noLogin}
                  collapsible={run.status === 'done'}
                  rulesPending={
                    run.status === 'running' &&
                    !!suiteStep &&
                    stepHasRules(suiteStep.assertions) &&
                    !step.assertionResults
                  }
                />
              )
            })}
          </div>
        )}

        <ScenarioRunHistorySection
          isSecretKey={isSecretKey}
          suiteId={suite.id}
          suiteName={suite.name}
          skippedStepIds={skippedStepIds}
          canReRunFailedSteps={!hasExtractRules}
          planReRun={(failedIds) => stepIdsToReplay(enabledSteps, failedIds)}
          planFromStep={useCallback((stepId: string) => stepIdsFromStep(enabledSteps, stepId), [enabledSteps])}
          isRunning={isRunning}
          onReRunFailedSteps={reRunFailedSteps}
        />
      </div>
      {productionRunDialog}
    </div>
  )
}
