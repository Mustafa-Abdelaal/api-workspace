import { create } from 'zustand'
import type { ScenarioRunResult, ScenarioStepRun, ScenarioThreadStatus } from '@/types/scenario'

interface ScenarioRunState {
  runs: Record<string, ScenarioRunResult>
  startRun: (suiteId: string, steps: ScenarioStepRun[]) => void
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
  ) => void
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
      runs: { ...s.runs, [suiteId]: { status: 'running', steps } },
    })),

  setThreadStatus: (suiteId, stepId, threadIndex, status) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      return { runs: { ...s.runs, [suiteId]: updateThread(run, stepId, threadIndex, { status }) } }
    }),

  recordThreadResult: (suiteId, stepId, threadIndex, responseStatus, durationMs) =>
    set((s) => {
      const run = s.runs[suiteId]
      if (!run) return s
      const status = responseStatus >= 200 && responseStatus < 300 ? 'success' : 'error'
      return {
        runs: {
          ...s.runs,
          [suiteId]: updateThread(run, stepId, threadIndex, { status, responseStatus, durationMs }),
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
