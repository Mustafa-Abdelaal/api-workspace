import { create } from 'zustand'
import type {
  AssertionResult,
  ScenarioRunResult,
  ScenarioStepRun,
  ScenarioThreadStatus,
} from '@/types/scenario'

interface ScenarioRunState {
  runs: Record<string, ScenarioRunResult>
  startRun: (suiteId: string, steps: ScenarioStepRun[]) => void
  /** Pre-flight rejection: no thread ever fired. `unresolvedVariables` names the exact
   * `{{key}}`s that couldn't be resolved from any scope or any step's `extract` rules;
   * `blockReason` explains any other pre-flight failure (an OAuth 2.0 token fetch). */
  blockRun: (suiteId: string, unresolvedVariables: string[], blockReason?: string) => void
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

  startRun: (suiteId, steps) =>
    set((s) => ({
      runs: { ...s.runs, [suiteId]: { status: 'running', steps, threadVariables: {} } },
    })),

  blockRun: (suiteId, unresolvedVariables, blockReason) =>
    set((s) => ({
      runs: {
        ...s.runs,
        [suiteId]: { status: 'blocked', steps: [], threadVariables: {}, unresolvedVariables, blockReason },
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

export function resetScenarioRunStore() {
  useScenarioRunStore.setState({ runs: {} })
}
