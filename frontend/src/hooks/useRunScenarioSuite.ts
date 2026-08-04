import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BODY_METHODS, FIELD_STALE_TIME_MS } from '@/lib/constants'
import { dispatch } from '@/lib/requestDispatcher'
import { listFieldsForResource } from '@/features/fields/api'
import { fieldListForResourceQueryKey } from '@/features/fields/queries/useFieldList'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import { evaluateBatchAssertions, evaluatePerThreadAssertions } from '@/lib/scenarioAssertions'
import { mergeThreadVariables } from '@/lib/scenarioVariables'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useUIStore } from '@/lib/store'
import { useScenarioRunStore } from '@/stores/scenarioRunStore'
import { useCreateScenarioRun } from '@/features/scenarios/queries/useScenarioRunMutations'
import type { FieldsByResourceId } from '@/lib/driftValidator'
import type { ExecutionRequest } from '@/types/execution'
import type { ScenarioStep, ScenarioStepRun, ScenarioSuite } from '@/types/scenario'

/**
 * `true`/`false` once at least one step configured assertions and all/some failed;
 * `null` when the run had no assertions to evaluate at all (nothing to summarize).
 */
function overallPassed(steps: ScenarioStepRun[]): boolean | null {
  const results = steps.flatMap((step) => [
    ...(step.assertionResults?.perThread.flat() ?? []),
    ...(step.assertionResults?.batch ?? []),
  ])
  if (results.length === 0) return null
  return results.every((result) => result.pass)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Fires a scenario suite's steps in sort_order, fanning each step out to
 * `thread_count` simultaneous requests via the same client-side dispatcher
 * the single-request runner uses. Each step's url/headers/body are interpolated
 * against the active environment, project, and global variable scopes, plus a
 * run-scoped "Shared Thread Variables" pool — see `lib/scenarioVariables.ts` —
 * populated by earlier steps' `extract` rules (highest interpolation priority,
 * since it represents the freshest state for this run).
 * Once every thread in a step resolves, its `assertions` (if configured) are
 * evaluated: `perThread` rules against each thread's own response, `batch` rules
 * against the aggregate outcome — see `lib/scenarioAssertions.ts`.
 */
export function useRunScenarioSuite(suite: ScenarioSuite) {
  const queryClient = useQueryClient()
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const globalVariables = useUIStore((s) => s.globalVariables)
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(suite.project_id)
  const startRun = useScenarioRunStore((s) => s.startRun)
  const setThreadStatus = useScenarioRunStore((s) => s.setThreadStatus)
  const recordThreadResult = useScenarioRunStore((s) => s.recordThreadResult)
  const recordThreadFired = useScenarioRunStore((s) => s.recordThreadFired)
  const recordAssertionResults = useScenarioRunStore((s) => s.recordAssertionResults)
  const mergeVariables = useScenarioRunStore((s) => s.mergeThreadVariables)
  const finishRun = useScenarioRunStore((s) => s.finishRun)
  const clearRun = useScenarioRunStore((s) => s.clearRun)
  const run = useScenarioRunStore((s) => s.runs[suite.id])
  const { mutate: persistRun } = useCreateScenarioRun(suite.id)

  const isRunning = run?.status === 'running'

  /** Pre-fetches (via the shared TanStack cache) the field list for every distinct
   * `schema` assertion's `resourceId` on this step, so `evaluatePerThreadAssertions`
   * stays a pure, synchronous function. Undefined when the step has no schema assertions. */
  const loadSchemaFields = useCallback(
    async (step: ScenarioStep): Promise<FieldsByResourceId | undefined> => {
      const resourceIds = Array.from(
        new Set(
          (step.assertions?.perThread ?? [])
            .filter((assertion) => assertion.type === 'schema')
            .map((assertion) => assertion.resourceId),
        ),
      )
      if (resourceIds.length === 0) return undefined

      const entries = await Promise.all(
        resourceIds.map(async (resourceId) => {
          const fields = await queryClient.fetchQuery({
            queryKey: fieldListForResourceQueryKey(resourceId),
            queryFn: () => listFieldsForResource(resourceId),
            staleTime: FIELD_STALE_TIME_MS,
          })
          return [resourceId, fields] as const
        }),
      )
      return new Map(entries)
    },
    [queryClient],
  )

  const execute = useCallback(async () => {
    if (isRunning) return

    const startedAt = new Date().toISOString()
    const threadIndexes = Array.from({ length: Math.max(suite.thread_count, 1) }, (_, i) => i)
    const initialSteps: ScenarioStepRun[] = suite.steps.map((step) => ({
      stepId: step.id,
      label: step.label,
      threads: threadIndexes.map((threadIndex) => ({
        threadIndex,
        status: 'pending',
        responseStatus: null,
        durationMs: null,
        responseBody: null,
        firedAtMs: null,
      })),
    }))
    startRun(suite.id, initialSteps)

    const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const globalScope = buildVariableMap(globalVariables)

    for (const [index, step] of suite.steps.entries()) {
      if (index > 0 && suite.delay_ms > 0) {
        await sleep(suite.delay_ms)
      }

      // Shared Thread Variables pool is read fresh each step — earlier steps in
      // this same run may have just written into it via `extract`.
      const threadScope = useScenarioRunStore.getState().runs[suite.id]?.threadVariables ?? {}
      const scopes = [threadScope, envScope, projectScope, globalScope]

      const rawHeaders: Record<string, string> = { ...(step.headers ?? {}) }
      const headers: Record<string, string> = {}
      for (const [key, value] of Object.entries(rawHeaders)) {
        headers[key] = interpolate(value, scopes)
      }
      const rawBody = BODY_METHODS.has(step.method) && step.body ? JSON.stringify(step.body) : null
      const body = rawBody ? interpolate(rawBody, scopes) : null
      if (body) {
        headers['Content-Type'] = 'application/json'
      }
      const url = interpolate(step.url, scopes)
      const request: ExecutionRequest = { method: step.method, url, headers, body }

      threadIndexes.forEach((threadIndex) => setThreadStatus(suite.id, step.id, threadIndex, 'running'))

      const threadResponses: Array<{ status: number; body: string } | undefined> = []
      await Promise.all(
        threadIndexes.map(async (threadIndex) => {
          // Captured synchronously before the first `await` — every thread's timestamp
          // lands in this same JS tick, which is the actual proof of simultaneous firing.
          recordThreadFired(suite.id, step.id, threadIndex, performance.now())
          const result = await dispatch(request)
          threadResponses[threadIndex] = { status: result.response.status, body: result.response.body }
          recordThreadResult(
            suite.id,
            step.id,
            threadIndex,
            result.response.status,
            result.response.durationMs,
            result.response.body,
          )
        }),
      )

      if (step.assertions) {
        const fieldsByResourceId = await loadSchemaFields(step)
        const perThread = threadIndexes.map((threadIndex) =>
          evaluatePerThreadAssertions(
            step.assertions?.perThread,
            {
              responseStatus: threadResponses[threadIndex]?.status ?? null,
              responseBody: threadResponses[threadIndex]?.body ?? null,
            },
            fieldsByResourceId,
          ),
        )
        const batch = evaluateBatchAssertions(
          step.assertions.batch,
          threadIndexes.map((threadIndex) => ({ responseStatus: threadResponses[threadIndex]?.status ?? null })),
        )
        recordAssertionResults(suite.id, step.id, perThread, batch)
      }

      if (step.extract) {
        const extracted = mergeThreadVariables(
          step.extract,
          threadIndexes,
          threadIndexes.map((threadIndex) => threadResponses[threadIndex]?.body ?? null),
        )
        mergeVariables(suite.id, extracted)
      }
    }

    finishRun(suite.id)

    const finishedRun = useScenarioRunStore.getState().runs[suite.id]
    if (finishedRun) {
      persistRun({
        steps: finishedRun.steps,
        thread_variables: finishedRun.threadVariables,
        passed: overallPassed(finishedRun.steps),
        started_at: startedAt,
        finished_at: new Date().toISOString(),
      })
    }
  }, [
    suite,
    envVarRows,
    projectVarRows,
    globalVariables,
    isRunning,
    startRun,
    setThreadStatus,
    recordThreadResult,
    recordThreadFired,
    recordAssertionResults,
    mergeVariables,
    finishRun,
    loadSchemaFields,
    persistRun,
  ])

  const reset = useCallback(() => clearRun(suite.id), [clearRun, suite.id])

  return { execute, reset, run, isRunning }
}
