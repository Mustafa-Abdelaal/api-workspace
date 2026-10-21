import { useCallback, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BODY_METHODS, FIELD_STALE_TIME_MS } from '@/lib/constants'
import { dispatch } from '@/lib/requestDispatcher'
import { listFieldsForEndpoint, listFieldsForResource } from '@/features/fields/api'
import { fieldListForEndpointQueryKey, fieldListForResourceQueryKey } from '@/features/fields/queries/useFieldList'
import { listEndpoints } from '@/features/endpoints/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { buildOverrideMap, buildVariableMap, unwrapVariableKey } from '@/lib/interpolation'
import { buildExecutionRequest, type BuiltExecutionRequest } from '@/lib/buildExecutionRequest'
import { evaluateBatchAssertions, evaluatePerThreadAssertions, type SchemaContract, type SchemaContractsByResourceId } from '@/lib/scenarioAssertions'
import { buildResponseRoot, withBuiltinFieldLists } from '@/lib/responseContract'
import { computeRunOutcome, outcomeToLegacyPassed } from '@/lib/scenarioRunOutcome'
import { mergeThreadVariables, splitExtractedByScope } from '@/lib/scenarioVariables'
import { authInjectionKeys, resolveEffectiveAuthConfig, type AuthConfig } from '@/lib/authInjector'
import { normalizeHeaderKey, redactSharedRequest } from '@/lib/headerDedupe'
import { redactRunForHistory, sentCredentialValues, workflowSecretVariableKeys } from '@/lib/scenarioRunRedaction'
import { isAuthorizationCode, isClientCredentials, oauth2TokenVariable } from '@/lib/oauth2'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import {
  environmentVariableQueryKey,
  useEnvironmentAuthConfig,
  useEnvironmentVariableList,
  useUpsertEnvironmentVariable,
} from '@/features/variables/queries/useEnvironments'
import { useUpsertGlobalVariable, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useOAuth2Token } from '@/hooks/useOAuth2Token'
import { useRefreshAuthToken } from '@/hooks/useRefreshAuthToken'
import { scenarioRunControllers, scenarioSessionEpoch, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { useCreateScenarioRun } from '@/features/scenarios/queries/useScenarioRunMutations'
import type { Endpoint } from '@/types/endpoint'
import type { Project, ProjectDefaultHeader } from '@/types/project'
import type { ScenarioStep, ScenarioStepRun, ScenarioSuite } from '@/types/scenario'
import type { EnvironmentVariable, VariableOverride } from '@/types/variable'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Interpolates one step's headers (incl. project defaults + auth) and body/url against
 * `scopes` (index 0 = highest priority, matching `interpolate()`'s own convention), and
 * builds the exact `ExecutionRequest` `dispatch()` receives via the shared
 * `buildExecutionRequest()` — shared by the real dispatch loop and the pre-flight
 * simulation below so both can never diverge on what "resolved" means (Phase 6.2 P0-5). */
function buildStepRequest(
  step: ScenarioStep,
  scopes: Array<Record<string, string>>,
  project: Project | undefined,
  projectDefaultHeaders: ProjectDefaultHeader[],
): BuiltExecutionRequest {
  const rawBody = BODY_METHODS.has(step.method) && step.body ? JSON.stringify(step.body) : null
  const explicitHeaders = Object.entries(step.headers ?? {}).map(([key, value]) => ({ key, value }))

  // Shared by every request builder (Send, Workflow real run, Workflow dry run) so
  // auth-vs-header precedence, Content-Type precedence, and header de-duplication can
  // never diverge between them again (2026-08-17 audit §2.0/§9 Q1).
  return buildExecutionRequest({
    method: step.method,
    url: step.url,
    pathParams: step.path_params,
    rawBody,
    explicitHeaders,
    scopes,
    authType: step.auth_type,
    authConfig: step.auth_config,
    projectDefaultAuthType: project?.default_auth_type,
    projectDefaultAuthConfig: project?.default_auth_config as AuthConfig | null,
    projectDefaultHeaders,
    baseUrl: project?.base_url ?? '',
  })
}

/** Pre-flight dry pass: walks every step in order, simulating (not firing) each step's
 * interpolation the same way the real run will, and accumulates every `{{key}}` that can't
 * be resolved from `sessionScope`/`overrideScope`/`envScope`/`projectScope`/`globalScope` or any *earlier* step's `extract`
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
  overrideScope: Record<string, string>,
  envScope: Record<string, string>,
  projectScope: Record<string, string>,
  globalScope: Record<string, string>,
  project: Project | undefined,
  projectDefaultHeaders: ProjectDefaultHeader[],
): string[] {
  const declaredScope: Record<string, string> = {}
  const allUnresolved = new Set<string>()

  for (const step of suite.steps) {
    const scopes = [declaredScope, sessionScope, overrideScope, envScope, projectScope, globalScope]
    const { unresolvedKeys } = buildStepRequest(step, scopes, project, projectDefaultHeaders)
    for (const key of unresolvedKeys) allUnresolved.add(key)

    for (const rule of step.extract ?? []) {
      const key = rule.variableKey.trim()
      if (key) declaredScope[key] = ''
    }
  }

  return Array.from(allUnresolved)
}

/** Stands in for a variable's value to see whether a step's request carries it — through its URL,
 * headers, body or auth, its own or the project's default — without needing the value itself. */
const VARIABLE_PROBE = 'postboyLoginTokenProbe7f3a'

/** The steps whose request sends `key` (Login Token Automation's token variable). */
function stepIdsSendingVariable(
  steps: ScenarioStep[],
  key: string,
  project: Project | undefined,
  projectDefaultHeaders: ProjectDefaultHeader[],
): Set<string> {
  const ids = new Set<string>()
  for (const step of steps) {
    const { request } = buildStepRequest(step, [{ [key]: VARIABLE_PROBE }], project, projectDefaultHeaders)
    const sent = [request.url, request.body ?? '', ...Object.values(request.headers)]
    if (sent.some((part) => part.includes(VARIABLE_PROBE))) ids.add(step.id)
  }
  return ids
}

/** The OAuth 2.0 configs `steps` will send with whose token variable is empty in every
 * scope, one per token variable (ADR 026 §3). A run fetches a missing Client Credentials
 * token once in its pre-flight, before any thread fans out; a missing Authorization Code
 * token blocks it, since a run can't sign in for the user. A step with its own
 * `Authorization` header sends no configured auth, so it needs no token. */
function missingOAuth2Tokens(
  steps: ScenarioStep[],
  scopes: Array<Record<string, string>>,
  project: Project | undefined,
): AuthConfig[] {
  const missing = new Map<string, AuthConfig>()
  for (const step of steps) {
    if (Object.keys(step.headers ?? {}).some((key) => normalizeHeaderKey(key) === 'authorization')) continue
    const config = resolveEffectiveAuthConfig(
      step.auth_type,
      step.auth_config,
      project?.default_auth_type,
      project?.default_auth_config as AuthConfig | null,
    )
    if (!isClientCredentials(config) && !isAuthorizationCode(config)) continue
    const key = oauth2TokenVariable(config)
    const stored = scopes.find((scope) => key in scope)?.[key] ?? ''
    // Keyed by token variable, and both grants default to the same one: an Authorization Code
    // config wins, so a Client Credentials fetch can't fill a token a step needs a sign-in for.
    if (!stored.trim() && (!missing.has(key) || isAuthorizationCode(config))) missing.set(key, config)
  }
  return [...missing.values()]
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
 * against the aggregate outcome — see `lib/scenarioAssertions.ts`. A `workflow`-scoped
 * `extract` rule (WF-06) stays inside the Workflow; any other rule also persists to its real
 * `scope` (env/project/global variable store; a missing scope is `env`) via the same upsert
 * mutations `useExecuteRequest.ts` uses, in addition to the ephemeral run-local pool.
 */

export function useRunScenarioSuite(suite: ScenarioSuite) {
  const queryClient = useQueryClient()
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === suite.project_id)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(suite.project_id)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const upsertGlobalVariable = useUpsertGlobalVariable()
  const { globalScope, overrideScope } = usePersonalVariableScopes(suite.project_id)
  // Scoped to this suite's own project, not the app's global top-bar selection — a suite
  // belonging to a different project than whatever's currently focused must never silently
  // borrow a foreign project's environment variables (Phase 6.2 P0-5/P0-6).
  const { environmentId: governingEnvironmentId, environment: governingEnvironment } = useGoverningEnvironment(suite.project_id)
  const { data: envVarRows = [] } = useEnvironmentVariableList(governingEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(suite.project_id)
  const upsertEnvVariable = useUpsertEnvironmentVariable(governingEnvironmentId, suite.project_id)
  const upsertProjectVariable = useUpsertProjectVariable(suite.project_id)
  const startRun = useScenarioRunStore((s) => s.startRun)
  const blockRun = useScenarioRunStore((s) => s.blockRun)
  const setThreadStatus = useScenarioRunStore((s) => s.setThreadStatus)
  const recordThreadResult = useScenarioRunStore((s) => s.recordThreadResult)
  const recordThreadFired = useScenarioRunStore((s) => s.recordThreadFired)
  const recordAssertionResults = useScenarioRunStore((s) => s.recordAssertionResults)
  const recordStepRequest = useScenarioRunStore((s) => s.recordStepRequest)
  const recordSentCredentials = useScenarioRunStore((s) => s.recordSentCredentials)
  const mergeVariables = useScenarioRunStore((s) => s.mergeThreadVariables)
  const mergeWorkflowVariables = useScenarioRunStore((s) => s.mergeWorkflowVariables)
  const finishRun = useScenarioRunStore((s) => s.finishRun)
  const clearRun = useScenarioRunStore((s) => s.clearRun)
  const run = useScenarioRunStore((s) => s.runs[suite.id])
  const { mutate: persistRun } = useCreateScenarioRun(suite.id)
  // Workflow token fetches aren't tied to one endpoint, so they go to the client-only journal.
  const { fetchToken: fetchOAuth2Token, isPending: isFetchingOAuth2Token } = useOAuth2Token({
    projectId: suite.project_id,
    endpointId: null,
  })

  // Login Token Automation (UX-workflow-login-automation-ignored): a run whose steps send the
  // automation's token variable logs in once in its pre-flight when that token is empty, like the
  // Client Credentials fetch below — never once per thread, and never as an automatic retry.
  const { data: envAuthConfig } = useEnvironmentAuthConfig(governingEnvironmentId)
  const loginTokenKey =
    envAuthConfig?.login_endpoint_id && envAuthConfig.token_path?.trim()
      ? unwrapVariableKey(envAuthConfig.token_variable_key).trim() || null
      : null
  const { refreshWithResult: refreshLoginToken, isPending: isRefreshingLoginToken } = useRefreshAuthToken({
    projectId: suite.project_id,
    environmentId: governingEnvironmentId,
    projectBaseUrl: project?.base_url ?? '',
    authConfig: envAuthConfig,
  })
  const loginTokenStepIds = useMemo(
    () => (loginTokenKey ? stepIdsSendingVariable(suite.steps, loginTokenKey, project, projectDefaultHeaders) : new Set<string>()),
    [loginTokenKey, suite.steps, project, projectDefaultHeaders],
  )

  // Masked in the Run view and in History (UX-workflow-secrets-in-run-history); the automation's
  // token variable counts as a credential however a step sends it.
  const secretKeys = useMemo(() => {
    const keys = workflowSecretVariableKeys(suite.steps, project)
    if (loginTokenKey) keys.add(loginTokenKey)
    return keys
  }, [suite.steps, project, loginTokenKey])

  // A pre-flight token fetch counts as running: the Run button shows it, and it can't be re-clicked.
  const isRunning = run?.status === 'running' || isFetchingOAuth2Token || isRefreshingLoginToken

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

  /** Whether the run will log in for `steps` before it fires: some step sends the automation's
   * token variable and no step in the run extracts it itself (the workflow then has its own login). */
  const willLogInFor = useCallback(
    (steps: ScenarioStep[]) =>
      loginTokenKey !== null &&
      steps.some((step) => loginTokenStepIds.has(step.id)) &&
      !steps.some((step) => (step.extract ?? []).some((rule) => rule.variableKey.trim() === loginTokenKey)),
    [loginTokenKey, loginTokenStepIds],
  )

  /** What would block a run of `steps` now. The automation's token variable isn't counted when
   * the run will log in for it. */
  const unresolvedFor = useCallback(
    (steps: ScenarioStep[]) => {
      const unresolved = simulateUnresolvedVariables(
        { ...suite, steps },
        sessionOverrides,
        overrideScope,
        envScope,
        projectScope,
        globalScope,
        project,
        projectDefaultHeaders,
      )
      return willLogInFor(steps) ? unresolved.filter((key) => key !== loginTokenKey) : unresolved
    },
    [suite, sessionOverrides, overrideScope, envScope, projectScope, globalScope, project, projectDefaultHeaders, willLogInFor, loginTokenKey],
  )

  // Skipped steps (UX-workflow-postman-runner-parity) are left out of every run and its pre-flight.
  const enabledSteps = useMemo(() => suite.steps.filter((step) => step.enabled !== false), [suite.steps])
  const unresolvedVariables = useMemo(() => unresolvedFor(enabledSteps), [unresolvedFor, enabledSteps])
  /** The variables a skipped step extracts, with that step — so the Run view can say a value is
   * unresolved because the only step that sets it is skipped. */
  const skippedExtractors = useMemo(() => {
    const extractors = new Map<string, { index: number; label: string }>()
    suite.steps.forEach((step, index) => {
      if (step.enabled !== false) return
      for (const rule of step.extract ?? []) {
        const key = rule.variableKey.trim()
        if (key && !extractors.has(key)) extractors.set(key, { index, label: step.label })
      }
    })
    return extractors
  }, [suite.steps])

  /** Pre-fetches (via the shared TanStack cache) the contract for every distinct `schema`
   * assertion's `resourceId` on this step, so `evaluatePerThreadAssertions` stays a pure,
   * synchronous function. The step's own endpoint Resource is checked as that endpoint returns it
   * (under `data`, a list, a paginator, plus its extra fields — ADR 030); any other Resource is
   * checked at the root of the body. Undefined when the step has no schema assertions. */
  const loadSchemaContracts = useCallback(
    async (step: ScenarioStep): Promise<SchemaContractsByResourceId | undefined> => {
      const resourceIds = Array.from(
        new Set(
          (step.assertions?.perThread ?? [])
            .filter((assertion) => assertion.type === 'schema')
            .map((assertion) => assertion.resourceId),
        ),
      )
      if (resourceIds.length === 0) return undefined

      // A contract that fails to load is left out, so its assertion fails as "contract not loaded"
      // instead of rejecting the whole run. Without the endpoint list there is no telling which
      // Resource is the endpoint's own, so none is guessed at the body's root.
      let endpoints: Endpoint[] = []
      if (step.endpoint_id) {
        try {
          endpoints = await queryClient.fetchQuery({
            queryKey: endpointListQueryKey(suite.project_id),
            queryFn: () => listEndpoints(suite.project_id),
            staleTime: FIELD_STALE_TIME_MS,
          })
        } catch {
          return new Map()
        }
      }
      const endpoint = endpoints.find((candidate) => candidate.id === step.endpoint_id)

      const entries = await Promise.all(
        resourceIds.map(async (resourceId): Promise<[string, SchemaContract] | null> => {
          try {
            const fields = await queryClient.fetchQuery({
              queryKey: fieldListForResourceQueryKey(resourceId),
              queryFn: () => listFieldsForResource(resourceId),
              staleTime: FIELD_STALE_TIME_MS,
            })
            if (!endpoint || endpoint.resource_id !== resourceId) {
              return [resourceId, { rootFields: fields, fieldsByResourceId: new Map() }]
            }

            const extraFields = await queryClient.fetchQuery({
              queryKey: fieldListForEndpointQueryKey(endpoint.id),
              queryFn: () => listFieldsForEndpoint(endpoint.id),
              staleTime: FIELD_STALE_TIME_MS,
            })
            return [
              resourceId,
              {
                rootFields: buildResponseRoot(endpoint, fields, extraFields) ?? fields,
                fieldsByResourceId: withBuiltinFieldLists(new Map([[resourceId, fields]])),
              },
            ]
          } catch {
            return null
          }
        }),
      )
      return new Map(entries.filter((entry) => entry !== null))
    },
    [queryClient, suite.project_id],
  )

  // Whether *any* step in this suite declares `extract` rules — "re-run failed steps only"
  // is restricted to suites with none, since extraction relies on the Shared Thread Variables
  // pool being seeded by *every earlier* step in run order; replaying an arbitrary failed
  // subset could silently read a stale/missing value an out-of-subset step would have
  // supplied. A suite with zero `extract` rules anywhere has no such inter-step dependency,
  // so any subset of its steps is safe to replay independently (2026-08-21 UX audit,
  // "re-run failed steps only" — scoped down from the full opportunity for this reason).
  const hasExtractRules = useMemo(() => suite.steps.some((step) => (step.extract?.length ?? 0) > 0), [suite.steps])

  /** One step's dispatch + assertion-evaluation + extraction, run at position `stepIndex`
   * within whatever batch is currently executing (`execute()`'s full suite, or
   * `executeFailedSteps()`'s filtered subset) — `stepIndex === 0` never waits out the
   * pre-step delay, matching the original single-loop behavior this was extracted from. */
  const runOneStep = useCallback(
    async (
      step: ScenarioStep,
      stepIndex: number,
      startedAt: string,
      runOriginPerfMs: number,
      runScopes: { override: Record<string, string>; env: Record<string, string> },
      signal?: AbortSignal,
    ): Promise<void> => {
      const threadIndexes = Array.from(
        { length: Math.max(step.thread_count ?? suite.thread_count, 1) },
        (_, i) => i,
      )
      // A logout while this step is in flight resets the store; its extractions are then dropped.
      const epoch = scenarioSessionEpoch()
      const stepDelayMs = step.delay_ms ?? suite.delay_ms
      if (stepIndex > 0 && stepDelayMs > 0) {
        await sleep(stepDelayMs)
        // Stop pressed during the pause: don't fire this step's threads at all.
        if (signal?.aborted) return
      }

      // Shared Thread Variables pool is read fresh each step — earlier steps in
      // this same run may have just written into it via `extract`.
      const threadScope = useScenarioRunStore.getState().runs[suite.id]?.threadVariables ?? {}
      // Session overrides sit directly under the run-local thread pool, matching the
      // session -> your overrides -> environment -> project -> global chain
      // useExecuteRequest.ts dispatches on.
      const scopes = [threadScope, sessionOverrides, runScopes.override, runScopes.env, projectScope, globalScope]

      const { request } = buildStepRequest(step, scopes, project, projectDefaultHeaders)
      // The request line a failed step shows (UX-workflow-failed-step-no-response), with the
      // credential query param masked like shared History (UX-workflow-secrets-in-run-history).
      const credentialKeys = authInjectionKeys(
        step.auth_type,
        step.auth_config,
        project?.default_auth_type,
        project?.default_auth_config as AuthConfig | null,
      )
      recordStepRequest(suite.id, step.id, { method: step.method, url: redactSharedRequest(request, credentialKeys).url })
      // Kept on the run so the Run view and History mask what comes back the same way.
      recordSentCredentials(suite.id, sentCredentialValues(request, credentialKeys))

      threadIndexes.forEach((threadIndex) => setThreadStatus(suite.id, step.id, threadIndex, 'running'))

      const threadResponses: Array<{ status: number; body: string } | undefined> = []
      await Promise.all(
        threadIndexes.map(async (threadIndex) => {
          // Captured synchronously before the first `await` — every thread's timestamp
          // lands in this same JS tick, which is the actual proof of simultaneous firing.
          const firedAtMs = performance.now()
          const firedAtEpochMs = Date.parse(startedAt) + (firedAtMs - runOriginPerfMs)
          recordThreadFired(suite.id, step.id, threadIndex, firedAtMs, firedAtEpochMs)
          const result = await dispatch(request, { signal })
          threadResponses[threadIndex] = { status: result.response.status, body: result.response.body }
          recordThreadResult(
            suite.id,
            step.id,
            threadIndex,
            result.response.status,
            result.response.durationMs,
            result.response.body,
            result.response.status === 0 ? result.response.statusText : undefined,
          )
        }),
      )

      if (step.assertions) {
        const schemaContracts = await loadSchemaContracts(step)
        const perThread = threadIndexes.map((threadIndex) =>
          evaluatePerThreadAssertions(
            step.assertions?.perThread,
            {
              responseStatus: threadResponses[threadIndex]?.status ?? null,
              responseBody: threadResponses[threadIndex]?.body ?? null,
            },
            schemaContracts,
          ),
        )
        const batch = evaluateBatchAssertions(
          step.assertions.batch,
          threadIndexes.map((threadIndex) => ({ responseStatus: threadResponses[threadIndex]?.status ?? null })),
        )
        recordAssertionResults(suite.id, step.id, perThread, batch)
      }

      if (step.extract && epoch === scenarioSessionEpoch()) {
        const extracted = mergeThreadVariables(
          step.extract,
          threadIndexes,
          threadIndexes.map((threadIndex) => threadResponses[threadIndex]?.body ?? null),
        )
        mergeVariables(suite.id, extracted)

        // A `workflow`-scoped value stays inside this Workflow (WF-06): it's kept for the Edit
        // view's Sends and written nowhere else. Any other rule also persists to its real store
        // (env/project/global) — mirrors the chain-rule persistence in useExecuteRequest.ts
        // (Finding 8: extraction previously never wrote past `scenarioRunStore`).
        const writes = splitExtractedByScope(step.extract, extracted)
        mergeWorkflowVariables(suite.id, writes.workflow)
        for (const { key, value, scope } of writes.persisted) {
          if (scope === 'global') {
            upsertGlobalVariable.mutate({ key, value })
          } else if (scope === 'project') {
            upsertProjectVariable.mutate({ key, value })
          } else {
            upsertEnvVariable.mutate({ key, value })
          }
        }
      }
    },
    [
      suite,
      project,
      projectDefaultHeaders,
      sessionOverrides,
      projectScope,
      globalScope,
      setThreadStatus,
      recordThreadFired,
      recordThreadResult,
      recordAssertionResults,
      recordStepRequest,
      recordSentCredentials,
      mergeVariables,
      mergeWorkflowVariables,
      upsertGlobalVariable,
      upsertEnvVariable,
      upsertProjectVariable,
      loadSchemaContracts,
    ],
  )

  /** Shared by `execute()` (the full suite) and `executeFailedSteps()` (an arbitrary
   * subset) — starts a fresh run containing exactly `steps`, dispatches each in order via
   * `runOneStep`, then finishes and persists it as its own new history entry. The pre-flight
   * below blocks it, with nothing sent, if anything it needs can't be resolved. */
  const runSteps = useCallback(
    async (steps: ScenarioStep[]) => {
      // Nothing to run (every step, or every failed step re-run, is skipped): no run is started or saved.
      if (isRunning || steps.length === 0) return

      // Pre-flight (Phase 6.2 P0-5): block the run entirely — zero dispatch calls, including for
      // concurrent/many-thread steps — if any step would send an unresolved `{{key}}` token.
      // Previously this fired every thread anyway with the literal template string, which the
      // backend rejected identically to a real bug; see the Scenario Workflow Audit §7a/§11.1
      // for the live repro this closes.
      const unresolvedForBatch = unresolvedFor(steps)
      if (unresolvedForBatch.length > 0) {
        blockRun(suite.id, unresolvedForBatch)
        return
      }

      // Scopes the run reads from: a pre-flight login or token fetch below writes its token into
      // the environment or the user's own override, so both are re-read from the cache after one.
      const readRunScopes = () => ({
        override: buildOverrideMap(
          queryClient.getQueryData<VariableOverride[]>(variableOverrideQueryKey(suite.project_id)) ?? [],
          governingEnvironmentId,
        ),
        env: governingEnvironmentId
          ? buildVariableMap(
              (queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey(governingEnvironmentId)) ?? envVarRows).map(
                (v) => ({ key: v.key, value: v.value ?? '' }),
              ),
            )
          : envScope,
      })
      let runScopes = { override: overrideScope, env: envScope }

      // Login Token Automation (UX-workflow-login-automation-ignored): log in once, before any
      // thread fans out, when a step sends the automation's token and it is empty. A failed login
      // blocks the run like an unresolved variable, naming the automation.
      if (loginTokenKey && willLogInFor(steps)) {
        const stored = [sessionOverrides, overrideScope, envScope, projectScope, globalScope].find((scope) => loginTokenKey in scope)?.[
          loginTokenKey
        ]
        if (!stored?.trim()) {
          const loggedIn = await refreshLoginToken()
          if (!loggedIn.ok) {
            blockRun(suite.id, [], `Login Token Automation couldn't get a token for {{${loginTokenKey}}}: ${loggedIn.error}`)
            return
          }
          runScopes = readRunScopes()
          if (!runScopes.override[loginTokenKey]?.trim() && !runScopes.env[loginTokenKey]?.trim()) {
            blockRun(suite.id, [], `Login Token Automation logged in, but {{${loginTokenKey}}} is still empty`)
            return
          }
        }
      }

      // OAuth 2.0 (ADR 026 §3): a missing Client Credentials token is fetched once here, so a
      // many-thread step can't set off one token request per thread. A failed fetch blocks the
      // run the same way an unresolved variable does, and so does a missing Authorization Code
      // token — the user signs in from a step's Auth first. Runs never refetch on a 401.
      const missingTokens = missingOAuth2Tokens(
        steps,
        [sessionOverrides, runScopes.override, runScopes.env, projectScope, globalScope],
        project,
      )
      const needsSignIn = missingTokens.find(isAuthorizationCode)
      if (needsSignIn) {
        blockRun(
          suite.id,
          [],
          `no OAuth 2.0 token in {{${oauth2TokenVariable(needsSignIn)}}}: sign in with Get new token in the step's Auth (or the project's Default Auth) first`,
        )
        return
      }
      if (missingTokens.length > 0) {
        for (const config of missingTokens) {
          const fetched = await fetchOAuth2Token(config)
          if (!fetched.ok) {
            blockRun(suite.id, [], `couldn't get an OAuth 2.0 token: ${fetched.error}`)
            return
          }
        }
        runScopes = readRunScopes()
      }

      const startedAt = new Date().toISOString()
      // Anchor pair for wall-clock display: `runOriginPerfMs` and `startedAt` are captured in the
      // same tick, so any later `performance.now()` reading can be converted to an absolute epoch
      // via `Date.parse(startedAt) + (perfNow - runOriginPerfMs)` — valid forever, unlike combining
      // a frozen `firedAtMs` with `performance.timeOrigin` re-evaluated in whatever session later
      // renders it (the concurrency timeline's Phase 6.2 P2-12 fabricated-timestamp bug).
      const runOriginPerfMs = performance.now()
      const initialSteps: ScenarioStepRun[] = steps.map((step) => {
        const stepThreadIndexes = Array.from(
          { length: Math.max(step.thread_count ?? suite.thread_count, 1) },
          (_, i) => i,
        )
        return {
          stepId: step.id,
          label: step.label,
          blocking: step.blocking,
          // So History marks the step detached for this run (ADR 037 §6.4).
          ...(step.detached_from ? { detachedFrom: step.detached_from } : {}),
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
      // The automation's token is a credential wherever it appears in what comes back, even when a
      // step sends it in a header the masking wouldn't otherwise treat as one.
      if (loginTokenKey) {
        const token = [sessionOverrides, runScopes.override, runScopes.env, projectScope, globalScope].find(
          (scope) => loginTokenKey in scope,
        )?.[loginTokenKey]
        if (token?.trim()) recordSentCredentials(suite.id, [token])
      }

      // Stop aborts the threads in flight (they come back as "Request cancelled") and the
      // steps after them never start; the run still finishes and is recorded as a failed run.
      const controller = new AbortController()
      scenarioRunControllers.set(suite.id, controller)
      for (const [index, step] of steps.entries()) {
        if (controller.signal.aborted) break
        await runOneStep(step, index, startedAt, runOriginPerfMs, runScopes, controller.signal)
      }

      finishRun(suite.id)

      const finishedRun = useScenarioRunStore.getState().runs[suite.id]
      if (finishedRun) {
        // `blocked` is always false here — that path already returned above before a single
        // dispatch call fired, so this run genuinely completed (Phase 6.2 P1-10).
        const outcome = computeRunOutcome(finishedRun.steps, false)
        // History is readable by every member: tokens are saved masked (UX-workflow-secrets-in-run-history).
        const shared = redactRunForHistory(
          finishedRun.steps,
          finishedRun.threadVariables,
          secretKeys,
          finishedRun.sentCredentials ?? [],
        )
        persistRun({
          steps: shared.steps,
          thread_variables: shared.threadVariables,
          passed: outcomeToLegacyPassed(outcome),
          started_at: startedAt,
          finished_at: new Date().toISOString(),
          // History labels each run with where it ran (ADR 037 §6.2).
          environment_name: governingEnvironment?.name ?? null,
        })
      }
    },
    [
      suite,
      isRunning,
      startRun,
      blockRun,
      finishRun,
      persistRun,
      runOneStep,
      project,
      sessionOverrides,
      overrideScope,
      governingEnvironmentId,
      governingEnvironment,
      envVarRows,
      envScope,
      projectScope,
      globalScope,
      fetchOAuth2Token,
      queryClient,
      unresolvedFor,
      loginTokenKey,
      willLogInFor,
      refreshLoginToken,
      recordSentCredentials,
      secretKeys,
    ],
  )

  const execute = useCallback(() => runSteps(enabledSteps), [runSteps, enabledSteps])

  /** The unresolved values that would block a re-run of just `stepIds` — what
   * `executeFailedSteps` checks, exposed so a caller can tell a re-run that sends nothing
   * from one that sends (the production confirmation skips the former). */
  const unresolvedForSteps = useCallback(
    (stepIds: string[]) => unresolvedFor(enabledSteps.filter((step) => stepIds.includes(step.id))),
    [unresolvedFor, enabledSteps],
  )

  /** Re-runs only the given step ids as a fresh, standalone run — persisted as its own new
   * history entry rather than mutating the run it re-ran from (no backend PATCH exists for
   * a `ScenarioRun`, and none is needed: a smaller run that's clearly newer in History already
   * tells the story). Restricted by the caller to suites with no `extract` rules anywhere
   * (`hasExtractRules`) — see that field's own comment for why. */
  const executeFailedSteps = useCallback(
    (stepIds: string[]) => runSteps(enabledSteps.filter((step) => stepIds.includes(step.id))),
    [runSteps, enabledSteps],
  )

  /** Logs in again with Login Token Automation after its token was rejected — offered by the Run
   * view under a step whose every thread got a 401. The run itself is never retried. */
  const refreshLoginTokenNow = useCallback(() => refreshLoginToken(), [refreshLoginToken])

  const reset = useCallback(() => clearRun(suite.id), [clearRun, suite.id])
  const cancel = useCallback(() => scenarioRunControllers.get(suite.id)?.abort(), [suite.id])

  return {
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
    loginToken: {
      stepIds: loginTokenStepIds,
      refresh: refreshLoginTokenNow,
      isRefreshing: isRefreshingLoginToken,
    },
  }
}
