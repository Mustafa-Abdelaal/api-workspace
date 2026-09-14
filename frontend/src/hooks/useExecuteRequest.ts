import { useCallback, useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import type { AuthConfig } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { buildExecutionRequest } from '@/lib/buildExecutionRequest'
import type { BuiltExecutionRequest } from '@/lib/buildExecutionRequest'
import { redactAuthorizationHeader } from '@/lib/headerDedupe'
import { describeUnresolvedUrl } from '@/lib/urlTokens'
import type { EndpointAuthType } from '@/types/endpoint'
import { resolveJsonPath } from '@/lib/jsonPath'
import { useExecutionStore } from '@/stores/executionStore'
import { useJournalStore } from '@/stores/journalStore'
import { useCreateRequestHistoryEntry } from '@/features/history/queries/useRequestHistory'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import type { ChainRule } from '@/types/chain'
import type { FormBodyRow } from '@/types/request'

const EMPTY_CHAIN_RULES: ChainRule[] = []
const EMPTY_FORM_ROWS: FormBodyRow[] = []
const EMPTY_DISABLED_HEADERS: string[] = []

interface UseExecuteRequestOptions {
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
  /** Project's default auth type, used to resolve authType: 'inherit'. */
  projectDefaultAuthType?: EndpointAuthType | null
  /** Project's default auth config, used to resolve authType: 'inherit'. */
  projectDefaultAuthConfig?: AuthConfig | null
  endpointName?: string | null
  endpointId?: string | null
  projectBaseUrl?: string
  /** When true (the URL bar's Base URL toggle switched off), the request is built with
   * no Base URL applied and no auth injected — see `buildExecutionRequest`'s
   * `baseUrlDisabled` for the URL side; auth is suppressed here by overriding every
   * auth input to 'none'/null before it reaches `buildExecutionRequest`, since a
   * different host makes this project's configured/inherited auth meaningless. */
  baseUrlDisabled?: boolean
  queryParams?: Array<{ key: string; value: string; enabled: boolean }> | null
  /** Project the open tab belongs to. Falls back to the sidebar's globally selected project (e.g. scratchpad tabs with no fixed project). */
  projectId?: string | null
}

export function useExecuteRequest(tabId: string, options: UseExecuteRequestOptions = {}) {
  const {
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    endpointName,
    endpointId,
    projectBaseUrl = '',
    baseUrlDisabled = false,
    queryParams,
    projectId,
  } = options

  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const formRows = useUIStore((s) => s.formRows[tabId] ?? EMPTY_FORM_ROWS)
  const urlencodedRows = useUIStore((s) => s.urlencodedRows[tabId] ?? EMPTY_FORM_ROWS)
  const pathParams = useUIStore((s) => s.pathParamDrafts[tabId])
  const globalVariables = useUIStore((s) => s.globalVariables)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const chainRules = useUIStore((s) => s.chainRules[tabId] ?? EMPTY_CHAIN_RULES)
  const upsertGlobalVariable = useUIStore((s) => s.upsertGlobalVariable)

  const globalSelectedProjectId = useUIStore((s) => s.selectedProjectId)
  const selectedProjectId = projectId ?? globalSelectedProjectId
  // Resolved against this tab's own project, not the raw global `activeEnvironmentId` —
  // otherwise a tab left open across a project switch could dispatch against another
  // project's environment (F-V3, mirrors the fix already applied in useRunScenarioSuite.ts).
  const { environmentId: activeEnvironmentId } = useGoverningEnvironment(selectedProjectId)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED_HEADERS)

  // Server state — TanStack Query is the source of truth for project and env vars
  const { data: projectVarRows = [] } = useProjectVariableList(selectedProjectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(selectedProjectId ?? '')

  // Chain-rule upsert mutations (write back to the API)
  const upsertProjectVariable = useUpsertProjectVariable(selectedProjectId)
  const upsertEnvVariable = useUpsertEnvironmentVariable(activeEnvironmentId, selectedProjectId)

  const setLoading = useExecutionStore((s) => s.setLoading)
  const setSuccess = useExecutionStore((s) => s.setSuccess)
  const setError = useExecutionStore((s) => s.setError)
  const setLastExecutedRequest = useExecutionStore((s) => s.setLastExecutedRequest)
  const tabExecution = useExecutionStore((s) => s.tabs[tabId])

  const addEntry = useJournalStore((s) => s.addEntry)
  const createHistoryEntry = useCreateRequestHistoryEntry(endpointId ?? null)

  const isLoading = tabExecution?.status === 'loading'
  const status = tabExecution?.status ?? 'idle'

  // Builds the exact `ExecutionRequest` `execute()` would dispatch, without dispatching
  // it — extracted so "Copy/Preview/Edit as cURL" (`RequestPanel.tsx`'s pre-Send fallback)
  // can reuse the real scope-resolution/auth/header/base-URL logic instead of a separate,
  // divergent reimplementation (audit F-B4: the old inline fallback did naive string
  // concatenation for the base URL, never interpolated `{{baseUrl}}`, and carried no
  // project defaults or auth). Returns `null` before the draft initializes.
  const buildRequest = useCallback((): BuiltExecutionRequest | null => {
    if (!draft) return null

    // Scope resolution order: Session → Active Environment → Project → Global
    const sessionScope = sessionOverrides
    const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const globalScope = buildVariableMap(globalVariables)
    const scopes = [sessionScope, envScope, projectScope, globalScope]

    // Determine effective body string: form/urlencoded rows take precedence over raw draft body
    const rawBody: string | null = (() => {
      if (!BODY_METHODS.has(draft.method)) return null
      if (bodyMode === 'form') {
        const enabled = formRows.filter((r) => r.enabled && r.key.trim())
        if (enabled.length === 0) return null
        return JSON.stringify(Object.fromEntries(enabled.map((r) => [r.key, r.value])))
      }
      if (bodyMode === 'urlencoded') {
        const enabled = urlencodedRows.filter((r) => r.enabled && r.key.trim())
        if (enabled.length === 0) return null
        return enabled.map((r) => `${encodeURIComponent(r.key)}=${encodeURIComponent(r.value)}`).join('&')
      }
      return draft.body.trim() ? draft.body : null
    })()
    // Matches the Content-Type `setBodyMode` already corrects any leftover explicit
    // header to when the user picks this encoder (`lib/store.ts`) — this is the
    // invisible default applied when no explicit header is present at all.
    const defaultContentType = bodyMode === 'urlencoded' ? 'application/x-www-form-urlencoded' : 'application/json'

    const explicitHeaders = draft.headers
      .filter((h) => h.enabled && h.key.trim())
      .map((h) => ({ key: h.key.trim(), value: h.value }))

    // Append enabled query params from the endpoint definition
    const enabledParams = (queryParams ?? []).filter((p) => p.enabled && p.key.trim())
    const extraQueryParams = Object.fromEntries(
      enabledParams.map((p) => [p.key, interpolate(p.value, scopes)]),
    )

    // Shared by every request builder (Send, Workflow real run, Workflow dry run) so
    // auth-vs-header precedence, Content-Type precedence, header de-duplication, and
    // unresolved-`{{variable}}` collection can never diverge between them again
    // (2026-08-17 audit §2.0/§9 Q1).
    return buildExecutionRequest({
      method: draft.method,
      url: draft.url,
      pathParams,
      rawBody,
      explicitHeaders,
      scopes,
      // A different (or absent) Base URL makes this project's configured/inherited auth
      // meaningless — suppressed at the input rather than in `buildExecutionRequest`
      // itself, so every other caller (Workflow runs, dry runs) is unaffected.
      authType: baseUrlDisabled ? 'none' : authType,
      authConfig: baseUrlDisabled ? null : authConfig,
      projectDefaultAuthType: baseUrlDisabled ? 'none' : projectDefaultAuthType,
      projectDefaultAuthConfig: baseUrlDisabled ? null : projectDefaultAuthConfig,
      projectDefaultHeaders,
      disabledProjectHeaderIds: disabledProjectHeaders,
      baseUrl: projectBaseUrl,
      baseUrlDisabled,
      extraQueryParams,
      defaultContentType,
    })
  }, [
    draft,
    bodyMode,
    formRows,
    urlencodedRows,
    sessionOverrides,
    envVarRows,
    projectVarRows,
    globalVariables,
    disabledProjectHeaders,
    projectDefaultHeaders,
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    projectBaseUrl,
    baseUrlDisabled,
    queryParams,
    pathParams,
  ])

  // Every `{{key}}`/`{pathParam}` still unresolved after interpolation across the whole
  // request (URL, body, headers) — the same `unresolvedKeys` the Workflow pre-flight check
  // blocks a run on (`useRunScenarioSuite.ts`), now surfaced for Send too instead of only
  // the narrower malformed-URL case `describeUnresolvedUrl` already caught (2026-08-20 UX
  // audit §19-4: "apply the same pre-flight to single-request Send").
  const unresolvedVariables = useMemo(() => buildRequest()?.unresolvedKeys ?? [], [buildRequest])

  const execute = useCallback(async () => {
    if (isLoading) return
    const built = buildRequest()
    if (!built) return
    const { request, unresolvedKeys } = built

    // Block entirely — zero dispatch — when any `{{variable}}`/`{pathParam}` is still
    // unresolved, mirroring the Workflow runner's pre-flight block (`useRunScenarioSuite.ts`)
    // instead of firing a request that would just 401/404 on the literal template text.
    // `RequestPanel.tsx` renders the "Run blocked" banner off this same `unresolvedVariables`
    // value, so the two can never disagree about why nothing was sent.
    if (unresolvedKeys.length > 0) return

    // Still block on a malformed final URL — `buildExecutionRequest` never runs
    // `collectUnresolvedKeys` against `effectiveBase` itself (only the raw path before it's
    // combined with the base URL), so an unresolved `{{var}}` living in the *base URL* (e.g.
    // an undefined `{{baseUrl}}`-referencing project setting) reaches `request.url` without
    // ever entering `unresolvedKeys` above — this is the one case that check doesn't cover
    // (2026-08-17 audit §2.5, findings 1-2).
    const unresolvedMessage = describeUnresolvedUrl(request.url)
    if (unresolvedMessage) {
      setError(tabId, unresolvedMessage)
      return
    }

    setLoading(tabId)

    setLastExecutedRequest(tabId, request)
    const result = await dispatch(request)

    if (result.response.status === 0) {
      setError(tabId, result.response.statusText)
    } else {
      setSuccess(tabId, result.response)
    }

    // Endpoint-scoped runs persist history server-side (Phase 6.2 P1-9) so it's
    // visible to teammates and capped per-endpoint instead of a client-only global
    // cap; scratchpad runs (no endpoint) have nowhere to scope persistence to and
    // keep using the client-only journal.
    if (endpointId) {
      createHistoryEntry.mutate({
        method: request.method,
        url: request.url,
        // Shared, per-endpoint history is readable by any project member — mask the
        // resolved Authorization value before it's persisted (F-A10). The dispatched
        // `request` above (and the client-only journal entry below) keep the real value.
        request_headers: redactAuthorizationHeader(request.headers),
        request_body: request.body,
        response_status_code: result.response.status,
        response_headers: result.response.headers,
        response_body: result.response.body,
        duration_ms: result.response.durationMs,
      })
    } else {
      addEntry({
        id: crypto.randomUUID(),
        endpointName: endpointName ?? null,
        endpointId: null,
        method: request.method,
        url: request.url,
        status: result.response.status,
        durationMs: result.response.durationMs,
        timestamp: new Date().toISOString(),
        request,
        response: result.response,
      })
    }

    // Apply post-request chain rules: extract JSON path values into variables
    if (chainRules.length > 0 && result.response.body) {
      let parsed: unknown = null
      try {
        parsed = JSON.parse(result.response.body)
      } catch {
        // Response is not JSON — skip all extraction rules
      }

      if (parsed !== null) {
        for (const rule of chainRules) {
          if (!rule.jsonPath.trim() || !rule.variableKey.trim()) continue
          const extracted = resolveJsonPath(parsed, rule.jsonPath)
          if (extracted === null) continue

          const key = rule.variableKey.trim()
          if (rule.scope === 'global') {
            upsertGlobalVariable(key, extracted)
          } else if (rule.scope === 'project') {
            if (selectedProjectId) {
              upsertProjectVariable.mutate({ key, value: extracted })
            } else {
              console.warn('[chain] Extraction scope "project" skipped — no project selected')
            }
          } else if (rule.scope === 'env') {
            if (activeEnvironmentId) {
              upsertEnvVariable.mutate({ key, value: extracted })
            } else {
              console.warn('[chain] Extraction scope "env" skipped — no active environment')
            }
          }
        }
      }
    }
  }, [
    buildRequest,
    isLoading,
    tabId,
    selectedProjectId,
    activeEnvironmentId,
    endpointName,
    endpointId,
    chainRules,
    setLoading,
    setSuccess,
    setError,
    setLastExecutedRequest,
    addEntry,
    createHistoryEntry,
    upsertGlobalVariable,
    upsertProjectVariable,
    upsertEnvVariable,
  ])

  return { execute, isLoading, status, buildRequestPreview: buildRequest, unresolvedVariables }
}
