import { create } from 'zustand'
import type {
  AssertionResult,
  ScenarioRunResult,
  ScenarioStepRequest,
  ScenarioStepRun,
  ScenarioThreadStatus,
} from '@/types/scenario'

interface ScenarioRunState {
  runs: Record<string, ScenarioRunResult>
  /** Workflow-local variables (WF-06), keyed by suite id (a new Workflow's temp tab id until it's
   * saved): the latest value each `scope: 'workflow'` extract rule produced in this session, from
   * a Run or an Edit-view Send. Edit-view Sends read them, so step 1's token feeds step 2's Send;
   * a Run starts from an empty pool, like a Postman collection run. Never persisted, never shown
   * in the Variables panel. */
  workflowVariables: Record<string, Record<string, string>>
  mergeWorkflowVariables: (suiteId: string, values: Record<string, string>) => void
  /** Drops one workflow's values — its suite was deleted. */
  clearWorkflowVariables: (suiteId: string) => void
  startRun: (suiteId: string, steps: ScenarioStepRun[], environmentName?: string | null) => void
  /** Pre-flight rejection: no thread ever fired. `unresolvedVariables` names the exact
   * `{{key}}`s that couldn't be resolved from any scope or any step's `extract` rules;
   * `blockReason` explains any other pre-flight failure (an OAuth 2.0 token fetch); `missingFile`
   * says that reason is a step short of its file, which the banner's Open Edit fixes. */
  blockRun: (suiteId: string, unresolvedVariables: string[], blockReason?: string, missingFile?: boolean) => void
  setThreadStatus: (
    suiteId: string,
    stepId: string,
    threadIndex: number,
    status: ScenarioThreadStatus,
  ) => void
  recordThreadResult: (
    suiteId: string,
    stepId: string,
    threadIndex: number,
    responseStatus: number,
    durationMs: number,
    responseBody: string,
    statusText?: string,
  ) => void
  recordThreadFired: (
    suiteId: string,
    stepId: string,
    threadIndex: number,
    firedAtMs: number,
    firedAtEpochMs: number,
  ) => void
  recordAssertionResults: (
    suiteId: string,
    stepId: string,
    perThread: AssertionResult[][],
    batch: AssertionResult[],
  ) => void
  /** The request line a step sent, shown in its thread detail and saved with the run. */
  recordStepRequest: (suiteId: string, stepId: string, request: ScenarioStepRequest) => void
  /** Adds credentials a step sent, so the Run view and History mask the same values. */
  recordSentCredentials: (suiteId: string, values: string[]) => void
  mergeThreadVariables: (suiteId: string, extracted: Record<string, string>) => void
  finishRun: (suiteId: string) => void
  clearRun: (suiteId: string) => void
}

function updateThread(
  run: ScenarioRunResult,
  stepId: string,
  threadIndex: number,
  patch: Partial<ScenarioRunResult['steps'][number]['threads'][number]>,
): ScenarioRunResult {
  return {
    ...run,
    steps: run.steps.map((step) =>
      step.stepId !== stepId
        ? step
        : {
            ...step,
            threads: step.threads.map((thread) =>
              thread.threadIndex !== threadIndex ? thread : { ...thread, ...patch },
            ),
          },
    ),
  }
}

export const useScenarioRunStore = create<ScenarioRunState>((set) => ({
  runs: {},
  workflowVariables: {},

  mergeWorkflowVariables: (suiteId, values) =>
    set((s) => {
      if (Object.keys(values).length === 0) return s
      return {
        workflowVariables: { ...s.workflowVariables, [suiteId]: { ...s.workflowVariables[suiteId], ...values } },
      }
    }),

  clearWorkflowVariables: (suiteId) =>
    set((s) => {
      if (!(suiteId in s.workflowVariables)) return s
      const next = { ...s.workflowVariables }
      delete next[suiteId]
      return { workflowVariables: next }
    }),

  startRun: (suiteId, steps, environmentName) =>
    set((s) => ({
      runs: { ...s.runs, [suiteId]: { status: 'running', steps, threadVariables: {}, environmentName } },
    })),

  blockRun: (suiteId, unresolvedVariables, blockReason, missingFile) =>
    set((s) => ({
      runs: {
        ...s.runs,
        [suiteId]: { status: 'blocked', steps: [], threadVariables: {}, unresolvedVariables, blockReason, missingFile },
      },
    })),

  setThreadStatus: (suiteId, stepId, threadIndex, status) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      return { runs: { ...s.runs, [suiteId]: updateThread(run, stepId, threadIndex, { status }) } }
    }),

  recordThreadResult: (suiteId, stepId, threadIndex, responseStatus, durationMs, responseBody, statusText) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      const status = responseStatus >= 200 && responseStatus < 300 ? 'success' : 'error'
      return {
        runs: {
          ...s.runs,
          [suiteId]: updateThread(run, stepId, threadIndex, { status, responseStatus, durationMs, responseBody, ...(statusText ? { statusText } : {}) }),
        },
      }
    }),

  recordThreadFired: (suiteId, stepId, threadIndex, firedAtMs, firedAtEpochMs) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      return {
        runs: {
          ...s.runs,
          [suiteId]: updateThread(run, stepId, threadIndex, { firedAtMs, firedAtEpochMs }),
        },
      }
    }),

  recordAssertionResults: (suiteId, stepId, perThread, batch) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      return {
        runs: {
          ...s.runs,
          [suiteId]: {
            ...run,
            steps: run.steps.map((step) =>
              step.stepId !== stepId ? step : { ...step, assertionResults: { perThread, batch } },
            ),
          },
        },
      }
    }),

  recordStepRequest: (suiteId, stepId, request) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      return {
        runs: {
          ...s.runs,
          [suiteId]: { ...run, steps: run.steps.map((step) => (step.stepId !== stepId ? step : { ...step, request })) },
        },
      }
    }),

  recordSentCredentials: (suiteId, values) =>
    set((s) => {
      const run = s.runs[suiteId]
      const known = new Set(run?.sentCredentials ?? [])
      const added = values.filter((value) => !known.has(value))
      if (!run || added.length === 0) return s
      return { runs: { ...s.runs, [suiteId]: { ...run, sentCredentials: [...known, ...added] } } }
    }),

  mergeThreadVariables: (suiteId, extracted) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run || Object.keys(extracted).length === 0) return s
      return {
        runs: {
          ...s.runs,
          [suiteId]: { ...run, threadVariables: { ...run.threadVariables, ...extracted } },
        },
      }
    }),

  finishRun: (suiteId) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      return { runs: { ...s.runs, [suiteId]: { ...run, status: 'done' } } }
    }),

  clearRun: (suiteId) =>
    set((s) => {
      const next = { ...s.runs }
      delete next[suiteId]
      return { runs: next }
    }),
}))

/** The controller of each suite's run in flight, kept outside React: the Run view unmounts on
 * Run → Edit → Run while the run (and its store state) carries on, and the remounted Stop button
 * must still reach it. */
export const scenarioRunControllers = new Map<string, AbortController>()

let sessionEpoch = 0

/** Changes whenever the store is reset (logout/login). A run step or Edit-view Send captures it
 * before it dispatches and writes what it extracted only if it hasn't changed, so a response that
 * lands after logout can't hand the previous user's values to the next one. */
export function scenarioSessionEpoch(): number {
  return sessionEpoch
}

/** Forgets every run and workflow value and stops every run in flight — runs on logout and login
 * (`lib/store.ts`), since both hold response data and extracted tokens that belong to the
 * signed-in user; tests call it too. */
export function resetScenarioRunStore() {
  for (const controller of scenarioRunControllers.values()) controller.abort()
  scenarioRunControllers.clear()
  sessionEpoch += 1
  useScenarioRunStore.setState({ runs: {}, workflowVariables: {} })
}
