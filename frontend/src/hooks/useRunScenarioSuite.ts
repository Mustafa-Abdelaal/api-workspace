import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BODY_METHODS, FIELD_STALE_TIME_MS } from '@/lib/constants'
import { dispatch } from '@/lib/requestDispatcher'
import { listFieldsForResource } from '@/features/fields/api'
import { fieldListForResourceQueryKey } from '@/features/fields/queries/useFieldList'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import { evaluateBatchAssertions, evaluatePerThreadAssertions } from '@/lib/scenarioAssertions'
import { mergeThreadVariables } from '@/lib/scenarioVariables'
import { resolveRequestAuthHeaders } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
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
 * `step.thread_count ?? suite.thread_count` simultaneous requests (and delaying by
 * `step.delay_ms ?? suite.delay_ms` before it) via the same client-side dispatcher
 * the single-request runner uses — per-step overrides let one suite chain 1-thread
 * setup steps into a many-thread race step. Each step's url/headers/body are
 * interpolated against the active environment, project, and global variable scopes,
 * plus a run-scoped "Shared Thread Variables" pool — see `lib/scenarioVariables.ts` —
 * populated by earlier steps' `extract` rules (highest interpolation priority,
 * since it represents the freshest state for this run).
 * Once every thread in a step resolves, its `assertions` (if configured) are
 * evaluated: `perThread` rules against each thread's own response, `batch` rules
 * against the aggregate outcome — see `lib/scenarioAssertions.ts`. `extract` rules
 * also persist to the rule's real `scope` (env/project/global variable store, default
 * `env`) via the same upsert mutations `useExecuteRequest.ts` uses, in addition to the
 * ephemeral run-local pool — a run/tab closing no longer discards the extracted value.
 */
export function useRunScenarioSuite(suite: ScenarioSuite) {
  const queryClient = useQueryClient()
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === suite.project_id)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(suite.project_id)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const globalVariables = useUIStore((s) => s.globalVariables)
  const upsertGlobalVariable = useUIStore((s) => s.upsertGlobalVariable)
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(suite.project_id)
  const upsertEnvVariable = useUpsertEnvironmentVariable(activeEnvironmentId)
  const upsertProjectVariable = useUpsertProjectVariable(suite.project_id)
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
    const initialSteps: ScenarioStepRun[] = suite.steps.map((step) => {
      const stepThreadIndexes = Array.from(
        { length: Math.max(step.thread_count ?? suite.thread_count, 1) },
        (_, i) => i,
      )
      return {
        stepId: step.id,
        label: step.label,
        threads: stepThreadIndexes.map((threadIndex) => ({
          threadIndex,
          status: 'pending',
          responseStatus: null,
          durationMs: null,
          responseBody: null,
          firedAtMs: null,
        })),
      }
    })
    startRun(suite.id, initialSteps)

    const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const globalScope = buildVariableMap(globalVariables)

    for (const [index, step] of suite.steps.entries()) {
      const threadIndexes = Array.from(
        { length: Math.max(step.thread_count ?? suite.thread_count, 1) },
        (_, i) => i,
      )
      const stepDelayMs = step.delay_ms ?? suite.delay_ms
      if (index > 0 && stepDelayMs > 0) {
        await sleep(stepDelayMs)
      }

      // Shared Thread Variables pool is read fresh each step — earlier steps in
      // this same run may have just written into it via `extract`.
      const threadScope = useScenarioRunStore.getState().runs[suite.id]?.threadVariables ?? {}
      const scopes = [threadScope, envScope, projectScope, globalScope]

      const rawHeaders: Record<string, string> = { ...(step.headers ?? {}) }
      const headers: Record<string, string> = {}

      // Project default headers (e.g. the Content-Type/Accept seeded on project creation)
      // apply to every step the same way they apply to a single request in the request
      // builder (useExecuteRequest.ts) — a step's own explicit header of the same key
      // (case-insensitively) always wins.
      const stepHeaderKeys = new Set(Object.keys(rawHeaders).map((k) => k.trim().toLowerCase()))
      for (const ph of projectDefaultHeaders) {
        const key = ph.key.trim()
        if (key && !stepHeaderKeys.has(key.toLowerCase())) {
          headers[key] = interpolate(ph.value, scopes)
        }
      }

      for (const [key, value] of Object.entries(rawHeaders)) {
        headers[key] = interpolate(value, scopes)
      }

      // Finding 11 — inject the step's own (or endpoint-snapshotted) auth, same as the
      // single-request builder's `useExecuteRequest.ts`, unless a header already sets it.
      const hasExplicitAuthHeader = Object.keys(rawHeaders).some((key) => key.trim().toLowerCase() === 'authorization')
      const flatVariableMap = { ...globalScope, ...projectScope, ...envScope, ...threadScope }
      const authHeaders = resolveRequestAuthHeaders(
        step.auth_type,
        step.auth_config,
        project?.default_auth_type,
        project?.default_auth_config as AuthConfig | null,
        hasExplicitAuthHeader,
        flatVariableMap,
      )
      Object.assign(headers, authHeaders)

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

        // Also persist each extracted variable to its real store (env/project/global),
        // not just the run's own ephemeral display pool — mirrors the working chain-rule
        // persistence in useExecuteRequest.ts (Finding 8: extraction previously never
        // wrote past `scenarioRunStore`, so later runs/tabs silently read stale values).
        for (const rule of step.extract) {
          const key = rule.variableKey.trim()
          const value = extracted[key]
          if (value === undefined) continue
          const scope = rule.scope ?? 'env'
          if (scope === 'global') {
            upsertGlobalVariable(key, value)
          } else if (scope === 'project') {
            upsertProjectVariable.mutate({ key, value })
          } else {
            upsertEnvVariable.mutate({ key, value })
          }
        }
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
    project,
    projectDefaultHeaders,
    envVarRows,
    projectVarRows,
    globalVariables,
    upsertGlobalVariable,
    upsertEnvVariable,
    upsertProjectVariable,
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
