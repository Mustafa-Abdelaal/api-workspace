import { useCallback, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BODY_METHODS, FIELD_STALE_TIME_MS } from '@/lib/constants'
import { dispatch } from '@/lib/requestDispatcher'
import { listFieldsForResource } from '@/features/fields/api'
import { fieldListForResourceQueryKey } from '@/features/fields/queries/useFieldList'
import { interpolate, buildVariableMap, resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { combineBaseAndPath, appendQueryParams } from '@/lib/urlUtils'
import { evaluateBatchAssertions, evaluatePerThreadAssertions } from '@/lib/scenarioAssertions'
import { computeRunOutcome, outcomeToLegacyPassed } from '@/lib/scenarioRunOutcome'
import { mergeThreadVariables } from '@/lib/scenarioVariables'
import { dedupeProjectDefaultHeaders, setHeader, normalizeHeaderKey } from '@/lib/headerDedupe'
import { extractUrlTokens } from '@/lib/urlTokens'
import { resolveRequestAuthHeaders, resolveRequestAuthQueryParams } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useScenarioRunStore } from '@/stores/scenarioRunStore'
import { useCreateScenarioRun } from '@/features/scenarios/queries/useScenarioRunMutations'
import type { FieldsByResourceId } from '@/lib/driftValidator'
import type { ExecutionRequest } from '@/types/execution'
import type { Project, ProjectDefaultHeader } from '@/types/project'
import type { ScenarioStep, ScenarioStepRun, ScenarioSuite } from '@/types/scenario'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const UNRESOLVED_VAR_RE = /\{\{([^}]+)}}/g

/** Reuses `interpolate()`'s own unresolved-marker regex to collect every `{{key}}` still
 * present in an already-interpolated value into `unresolved`, keys trimmed to match
 * `interpolate()`'s own key-trim behavior. */
function collectUnresolvedKeys(value: string, unresolved: Set<string>): void {
  for (const match of value.matchAll(UNRESOLVED_VAR_RE)) {
    unresolved.add(match[1].trim())
  }
}

interface BuiltStepRequest {
  request: ExecutionRequest
  /** `{{key}}` names still present in the built request after interpolation. */
  unresolvedKeys: string[]
}

/** Interpolates one step's headers (incl. project defaults + auth) and body/url against
 * `scopes` (index 0 = highest priority, matching `interpolate()`'s own convention), and
 * builds the exact `ExecutionRequest` `dispatch()` receives — shared by the real dispatch
 * loop and the pre-flight simulation below so both can never diverge on what "resolved"
 * means (Phase 6.2 P0-5). */
function buildStepRequest(
  step: ScenarioStep,
  scopes: Array<Record<string, string>>,
  project: Project | undefined,
  projectDefaultHeaders: ProjectDefaultHeader[],
): BuiltStepRequest {
  const unresolved = new Set<string>()
  const rawHeaders: Record<string, string> = { ...(step.headers ?? {}) }
  const headers: Record<string, string> = {}

  // Finding 11 — inject the step's own (or endpoint-snapshotted) auth, same as the
  // single-request builder's `useExecuteRequest.ts`, unless a header already sets it.
  const hasExplicitAuthHeader = Object.keys(rawHeaders).some((key) => normalizeHeaderKey(key) === 'authorization')
  // Reverse of `scopes`' own priority order (index 0 = highest) so the last spread wins —
  // matches `interpolate()`'s first-match-wins semantics via plain-object override order.
  const flatVariableMap = Object.assign({}, ...[...scopes].reverse()) as Record<string, string>
  const authHeaders = resolveRequestAuthHeaders(
    step.auth_type,
    step.auth_config,
    project?.default_auth_type,
    project?.default_auth_config as AuthConfig | null,
    hasExplicitAuthHeader,
    flatVariableMap,
  )
  for (const [key, value] of Object.entries(authHeaders)) {
    collectUnresolvedKeys(value, unresolved)
    setHeader(headers, key, value)
  }
  // Keys the injected auth header(s) already claimed — a project default of the same key
  // (e.g. a literal `Authorization` default, easy to add by accident from a copied fetch
  // request) must not silently overwrite them below; auth wins, the least-surprising
  // precedence (2026-08-17 audit F-A4).
  const authHeaderKeys = new Set(Object.keys(authHeaders).map((k) => normalizeHeaderKey(k)))

  // Content-Type default is set before the step's own headers/project defaults are
  // applied — same relative order as `useExecuteRequest.ts` — so an explicit step header
  // of the same name (any case) always overrides it below instead of getting silently
  // overwritten by this default (audit F-H2).
  const rawBody = BODY_METHODS.has(step.method) && step.body ? JSON.stringify(step.body) : null
  const body = rawBody ? interpolate(rawBody, scopes) : null
  if (body) {
    collectUnresolvedKeys(body, unresolved)
    setHeader(headers, 'Content-Type', 'application/json')
  }

  // Project default headers (e.g. the Content-Type/Accept seeded on project creation)
  // apply to every step the same way they apply to a single request in the request
  // builder (useExecuteRequest.ts) — a step's own explicit header of the same key
  // (case-insensitively) always wins, so this runs before the step's own headers below.
  const stepHeaderKeys = new Set(Object.keys(rawHeaders).map((k) => normalizeHeaderKey(k)))
  for (const ph of dedupeProjectDefaultHeaders(projectDefaultHeaders)) {
    const key = ph.key.trim()
    const normalizedKey = normalizeHeaderKey(key)
    if (key && !stepHeaderKeys.has(normalizedKey) && !authHeaderKeys.has(normalizedKey)) {
      const value = interpolate(ph.value, scopes)
      collectUnresolvedKeys(value, unresolved)
      setHeader(headers, key, value)
    }
  }

  // The step's own explicit headers apply last, so they win over both the Content-Type
  // default and any project default of the same name — matching `useExecuteRequest.ts`'s
  // precedence, and using a case-safe overwrite so a header differing only by case from
  // an earlier write replaces it rather than surviving as a second key that later merges
  // into one comma-joined value on the wire (audit F-H1).
  for (const [key, value] of Object.entries(rawHeaders)) {
    const interpolated = interpolate(value, scopes)
    collectUnresolvedKeys(interpolated, unresolved)
    setHeader(headers, key, interpolated)
  }
  // A custom-mode step's url is a bare path with no project base URL applied yet
  // (unlike an endpoint-mode step, whose url is already fully combined at selection
  // time) — combine it the same way the single-request builder does
  // (useExecuteRequest.ts) so a scheme-less path doesn't reach dispatch() and get
  // silently resolved against the app's own origin by fetch().
  const rawUrl = interpolate(step.url, scopes)
  collectUnresolvedKeys(rawUrl, unresolved)
  // A bare `{pathParam}` (single-brace, Postman/Swagger-style) is never touched by
  // `interpolate()` (which only recognizes `{{var}}`) — so a step url authored with the
  // wrong syntax previously reached dispatch untouched, firing `thread_count` real requests
  // at the literal, percent-encoded token instead of being caught pre-flight (2026-08-17
  // audit §2.5, finding 3). Reuses `{token}`-bracketed form (not the bare name) so it reads
  // distinctly from a `{{var}}`-style entry in the same blocked-run list.
  for (const token of extractUrlTokens(rawUrl).pathParams) {
    unresolved.add(`{${token}}`)
  }
  const effectiveBase = resolveEffectiveBaseUrl(project?.base_url ?? '', scopes)
  let url = effectiveBase && !rawUrl.match(/^https?:\/\//) ? combineBaseAndPath(effectiveBase, rawUrl) : rawUrl

  // Query-param API key auth (e.g. `?api_key=...`) — the one auth shape a header can't
  // express (2026-08-17 audit F-A3).
  const authQueryParams = resolveRequestAuthQueryParams(
    step.auth_type,
    step.auth_config,
    project?.default_auth_type,
    project?.default_auth_config as AuthConfig | null,
    flatVariableMap,
  )
  for (const value of Object.values(authQueryParams)) {
    collectUnresolvedKeys(value, unresolved)
  }
  url = appendQueryParams(url, authQueryParams)

  return {
    request: { method: step.method, url, headers, body },
    unresolvedKeys: Array.from(unresolved),
  }
}

/** Pre-flight dry pass: walks every step in order, simulating (not firing) each step's
 * interpolation the same way the real run will, and accumulates every `{{key}}` that can't
 * be resolved from `sessionScope`/`envScope`/`projectScope`/`globalScope` or any *earlier* step's `extract`
 * rule — matching the real run's actual resolution order, where a later step's extraction
 * can never retroactively satisfy an earlier step's reference. A step referencing a variable
 * only an earlier step's `extract` rule declares is correctly NOT flagged, even though that
 * rule's real value doesn't exist yet — this only checks whether a source is *declared*
 * anywhere reachable, not whether the eventual extraction will actually succeed (that
 * remains a runtime concern, same as today). Returns every unresolved key found across the
 * whole suite, not just the first, so the blocking banner can name them all at once. */
function simulateUnresolvedVariables(
  suite: ScenarioSuite,
  sessionScope: Record<string, string>,
  envScope: Record<string, string>,
  projectScope: Record<string, string>,
  globalScope: Record<string, string>,
  project: Project | undefined,
  projectDefaultHeaders: ProjectDefaultHeader[],
): string[] {
  const declaredScope: Record<string, string> = {}
  const allUnresolved = new Set<string>()

  for (const step of suite.steps) {
    const scopes = [declaredScope, sessionScope, envScope, projectScope, globalScope]
    const { unresolvedKeys } = buildStepRequest(step, scopes, project, projectDefaultHeaders)
    for (const key of unresolvedKeys) allUnresolved.add(key)

    for (const rule of step.extract ?? []) {
      const key = rule.variableKey.trim()
      if (key) declaredScope[key] = ''
    }
  }

  return Array.from(allUnresolved)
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
  const globalVariables = useUIStore((s) => s.globalVariables)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const upsertGlobalVariable = useUIStore((s) => s.upsertGlobalVariable)
  // Scoped to this suite's own project, not the app's global top-bar selection — a suite
  // belonging to a different project than whatever's currently focused must never silently
  // borrow a foreign project's environment variables (Phase 6.2 P0-5/P0-6).
  const { environmentId: governingEnvironmentId } = useGoverningEnvironment(suite.project_id)
  const { data: envVarRows = [] } = useEnvironmentVariableList(governingEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(suite.project_id)
  const upsertEnvVariable = useUpsertEnvironmentVariable(governingEnvironmentId)
  const upsertProjectVariable = useUpsertProjectVariable(suite.project_id)
  const startRun = useScenarioRunStore((s) => s.startRun)
  const blockRun = useScenarioRunStore((s) => s.blockRun)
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

  // Built once per render and reused by both the live pre-flight check below and the real
  // dispatch loop — neither the active environment nor project/global variables can change
  // mid-run. Recomputing this reactively (rather than only inside `execute()`) is what lets
  // the blocked-run banner reflect a just-fixed variable on dialog reopen without requiring
  // another Run click (Phase 6.2 P0-5 stale-banner follow-up).
  const envScope = useMemo(
    () => buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
    [envVarRows],
  )
  const projectScope = useMemo(
    () => buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
    [projectVarRows],
  )
  const globalScope = useMemo(() => buildVariableMap(globalVariables), [globalVariables])

  const unresolvedVariables = useMemo(
    () => simulateUnresolvedVariables(suite, sessionOverrides, envScope, projectScope, globalScope, project, projectDefaultHeaders),
    [suite, sessionOverrides, envScope, projectScope, globalScope, project, projectDefaultHeaders],
  )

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

    // Pre-flight (Phase 6.2 P0-5): block the run entirely — zero dispatch calls, including for
    // concurrent/many-thread steps — if any step would send an unresolved `{{key}}` token.
    // Previously this fired every thread anyway with the literal template string, which the
    // backend rejected identically to a real bug; see the Scenario Workflow Audit §7a/§11.1
    // for the live repro this closes. Reuses the same memoized `unresolvedVariables`/scopes the
    // dialog already displays live, so the check here can never diverge from what's on screen.
    if (unresolvedVariables.length > 0) {
      blockRun(suite.id, unresolvedVariables)
      return
    }

    const startedAt = new Date().toISOString()
    // Anchor pair for wall-clock display: `runOriginPerfMs` and `startedAt` are captured in the
    // same tick, so any later `performance.now()` reading can be converted to an absolute epoch
    // via `Date.parse(startedAt) + (perfNow - runOriginPerfMs)` — valid forever, unlike combining
    // a frozen `firedAtMs` with `performance.timeOrigin` re-evaluated in whatever session later
    // renders it (the concurrency timeline's Phase 6.2 P2-12 fabricated-timestamp bug).
    const runOriginPerfMs = performance.now()
    const initialSteps: ScenarioStepRun[] = suite.steps.map((step) => {
      const stepThreadIndexes = Array.from(
        { length: Math.max(step.thread_count ?? suite.thread_count, 1) },
        (_, i) => i,
      )
      return {
        stepId: step.id,
        label: step.label,
        blocking: step.blocking,
        threads: stepThreadIndexes.map((threadIndex) => ({
          threadIndex,
          status: 'pending',
          responseStatus: null,
          durationMs: null,
          responseBody: null,
          firedAtMs: null,
          firedAtEpochMs: null,
        })),
      }
    })
    startRun(suite.id, initialSteps)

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
      // Session overrides sit directly under the run-local thread pool, matching the
      // session -> environment -> project -> global chain useExecuteRequest.ts dispatches on.
      const scopes = [threadScope, sessionOverrides, envScope, projectScope, globalScope]

      const { request } = buildStepRequest(step, scopes, project, projectDefaultHeaders)

      threadIndexes.forEach((threadIndex) => setThreadStatus(suite.id, step.id, threadIndex, 'running'))

      const threadResponses: Array<{ status: number; body: string } | undefined> = []
      await Promise.all(
        threadIndexes.map(async (threadIndex) => {
          // Captured synchronously before the first `await` — every thread's timestamp
          // lands in this same JS tick, which is the actual proof of simultaneous firing.
          const firedAtMs = performance.now()
          const firedAtEpochMs = Date.parse(startedAt) + (firedAtMs - runOriginPerfMs)
          recordThreadFired(suite.id, step.id, threadIndex, firedAtMs, firedAtEpochMs)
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
      // `blocked` is always false here — that path already returned above before a single
      // dispatch call fired, so this run genuinely completed (Phase 6.2 P1-10).
      const outcome = computeRunOutcome(finishedRun.steps, false)
      persistRun({
        steps: finishedRun.steps,
        thread_variables: finishedRun.threadVariables,
        passed: outcomeToLegacyPassed(outcome),
        started_at: startedAt,
        finished_at: new Date().toISOString(),
      })
    }
  }, [
    suite,
    project,
    projectDefaultHeaders,
    envScope,
    projectScope,
    globalScope,
    unresolvedVariables,
    upsertGlobalVariable,
    upsertEnvVariable,
    upsertProjectVariable,
    isRunning,
    startRun,
    blockRun,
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

  return { execute, reset, run, isRunning, unresolvedVariables }
}
