import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { interpolate, buildVariableMap, resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { combineBaseAndPath, appendQueryParams } from '@/lib/urlUtils'
import { resolveRequestAuthHeaders, resolveRequestAuthQueryParams } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { dedupeProjectDefaultHeaders, redactAuthorizationHeader, setHeader, normalizeHeaderKey } from '@/lib/headerDedupe'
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
import type { ExecutionRequest } from '@/types/execution'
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
    queryParams,
    projectId,
  } = options

  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const formRows = useUIStore((s) => s.formRows[tabId] ?? EMPTY_FORM_ROWS)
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
  const upsertEnvVariable = useUpsertEnvironmentVariable(activeEnvironmentId)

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
  const buildRequest = useCallback((): ExecutionRequest | null => {
    if (!draft) return null

    // Scope resolution order: Session → Active Environment → Project → Global
    const sessionScope = sessionOverrides
    const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const globalScope = buildVariableMap(globalVariables)
    const scopes = [sessionScope, envScope, projectScope, globalScope]

    const flatVariableMap = { ...globalScope, ...projectScope, ...envScope, ...sessionScope }

    const headers: Record<string, string> = {}

    const hasAuthHeader = draft.headers.some(
      (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization',
    )
    // Shared with the Workflow real-run/dry-run paths so 'inherit' resolution and a
    // type-less auth_config (e.g. Postman-imported endpoints) resolve identically
    // everywhere instead of Send silently sending no auth (2026-08-17 audit F-A8).
    const authHeaders = resolveRequestAuthHeaders(
      authType,
      authConfig,
      projectDefaultAuthType,
      projectDefaultAuthConfig,
      hasAuthHeader,
      flatVariableMap,
    )
    Object.assign(headers, authHeaders)
    // Keys the injected auth header(s) already claimed — a project default of the same key
    // (e.g. a literal `Authorization` default, easy to add by accident from a copied fetch
    // request) must not silently overwrite them below; auth wins, the least-surprising
    // precedence (2026-08-17 audit F-A4).
    const authHeaderKeys = new Set(Object.keys(authHeaders).map((k) => normalizeHeaderKey(k)))

    // Determine effective body string: form rows take precedence over raw draft body
    const effectiveBody: string | null = (() => {
      if (!BODY_METHODS.has(draft.method)) return null
      if (bodyMode === 'form') {
        const enabled = formRows.filter((r) => r.enabled && r.key.trim())
        if (enabled.length === 0) return null
        return JSON.stringify(Object.fromEntries(enabled.map((r) => [r.key, r.value])))
      }
      return draft.body.trim() ? draft.body : null
    })()

    if (effectiveBody) {
      setHeader(headers, 'Content-Type', 'application/json')
    }

    // Endpoint-specific header keys (any state) suppress matching project defaults.
    // Dedup first so a duplicate project-default row (Phase 6.2 P0-2) can't put the
    // same header key on the wire twice.
    const draftHeaderKeys = new Set(
      draft.headers.filter((h) => h.key.trim()).map((h) => normalizeHeaderKey(h.key)),
    )
    for (const ph of dedupeProjectDefaultHeaders(projectDefaultHeaders)) {
      if (disabledProjectHeaders.includes(ph.id)) continue
      const key = ph.key.trim()
      const normalizedKey = normalizeHeaderKey(key)
      if (key && !draftHeaderKeys.has(normalizedKey) && !authHeaderKeys.has(normalizedKey)) {
        setHeader(headers, key, interpolate(ph.value, scopes))
      }
    }

    // A differently-cased key here (e.g. a project default already wrote `Content-Type`,
    // the user typed `content-type`) must override, not add a second key that later
    // merges into one comma-joined value on the wire (audit F-H1).
    for (const h of draft.headers) {
      if (h.enabled && h.key.trim()) {
        setHeader(headers, h.key.trim(), interpolate(h.value, scopes))
      }
    }

    const rawUrl = interpolate(draft.url, scopes)
    const effectiveBase = resolveEffectiveBaseUrl(projectBaseUrl, scopes)
    let resolvedUrl = effectiveBase && !rawUrl.match(/^https?:\/\//)
      ? combineBaseAndPath(effectiveBase, rawUrl)
      : rawUrl

    // Append enabled query params from endpoint definition
    const enabledParams = (queryParams ?? []).filter((p) => p.enabled && p.key.trim())
    resolvedUrl = appendQueryParams(
      resolvedUrl,
      Object.fromEntries(enabledParams.map((p) => [p.key, interpolate(p.value, scopes)])),
    )

    // Query-param API key auth (e.g. `?api_key=...`) — the one auth shape a header
    // can't express (2026-08-17 audit F-A3).
    resolvedUrl = appendQueryParams(
      resolvedUrl,
      resolveRequestAuthQueryParams(
        authType,
        authConfig,
        projectDefaultAuthType,
        projectDefaultAuthConfig,
        flatVariableMap,
      ),
    )
    const resolvedBody = effectiveBody ? interpolate(effectiveBody, scopes) : null

    return {
      method: draft.method,
      url: resolvedUrl,
      headers,
      body: resolvedBody,
    }
  }, [
    draft,
    bodyMode,
    formRows,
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
    queryParams,
  ])

  const execute = useCallback(async () => {
    if (isLoading) return
    const request = buildRequest()
    if (!request) return

    // Block on an unresolved `{{variable}}` or bare `{pathParam}` left in the URL after
    // interpolation, instead of firing it — on a private/local host (the demo's own
    // target) `dispatchDirect`'s `fetch()` never throws for a malformed-but-syntactically-
    // valid URL like `.../users/%7Bid%7D`, so `describeUnresolvedUrl`'s catch-block message
    // in `requestDispatcher.ts` was unreachable on exactly the path this app is demoed on
    // (2026-08-17 audit §2.5, findings 1-2). The Workflow runner already hard-blocks the
    // same way (`useRunScenarioSuite.ts`); this makes Send consistent with it.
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

  return { execute, isLoading, status, buildRequestPreview: buildRequest }
}
