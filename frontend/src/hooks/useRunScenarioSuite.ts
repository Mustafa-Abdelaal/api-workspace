import { useCallback } from 'react'
import { BODY_METHODS } from '@/lib/constants'
import { dispatch } from '@/lib/requestDispatcher'
import { useScenarioRunStore } from '@/stores/scenarioRunStore'
import type { ExecutionRequest } from '@/types/execution'
import type { ScenarioSuite, ScenarioStepRun } from '@/types/scenario'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Fires a scenario suite's steps in sort_order, fanning each step out to
 * `thread_count` simultaneous requests via the same client-side dispatcher
 * the single-request runner uses. No variable interpolation, chain rules, or
 * assertion evaluation — raw fire-and-record, matching what scenario_steps
 * actually stores today (assertions land with the Multi-Thread Assertion
 * Engine ticket).
 */
export function useRunScenarioSuite(suite: ScenarioSuite) {
  const startRun = useScenarioRunStore((s) => s.startRun)
  const setThreadStatus = useScenarioRunStore((s) => s.setThreadStatus)
  const recordThreadResult = useScenarioRunStore((s) => s.recordThreadResult)
  const finishRun = useScenarioRunStore((s) => s.finishRun)
  const clearRun = useScenarioRunStore((s) => s.clearRun)
  const run = useScenarioRunStore((s) => s.runs[suite.id])

  const isRunning = run?.status === 'running'

  const execute = useCallback(async () => {
    if (isRunning) return

    const threadIndexes = Array.from({ length: Math.max(suite.thread_count, 1) }, (_, i) => i)
    const initialSteps: ScenarioStepRun[] = suite.steps.map((step) => ({
      stepId: step.id,
      label: step.label,
      threads: threadIndexes.map((threadIndex) => ({
        threadIndex,
        status: 'pending',
        responseStatus: null,
        durationMs: null,
      })),
    }))
    startRun(suite.id, initialSteps)

    for (const [index, step] of suite.steps.entries()) {
      if (index > 0 && suite.delay_ms > 0) {
        await sleep(suite.delay_ms)
      }

      const headers: Record<string, string> = { ...(step.headers ?? {}) }
      const body = BODY_METHODS.has(step.method) && step.body ? JSON.stringify(step.body) : null
      if (body) {
        headers['Content-Type'] = 'application/json'
      }
      const request: ExecutionRequest = { method: step.method, url: step.url, headers, body }

      threadIndexes.forEach((threadIndex) => setThreadStatus(suite.id, step.id, threadIndex, 'running'))

      await Promise.all(
        threadIndexes.map(async (threadIndex) => {
          const result = await dispatch(request)
          recordThreadResult(suite.id, step.id, threadIndex, result.response.status, result.response.durationMs)
        }),
      )
    }

    finishRun(suite.id)
  }, [suite, isRunning, startRun, setThreadStatus, recordThreadResult, finishRun])

  const reset = useCallback(() => clearRun(suite.id), [clearRun, suite.id])

  return { execute, reset, run, isRunning }
}
