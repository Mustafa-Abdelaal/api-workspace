import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { buildAuthHeaders } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { dedupeProjectDefaultHeaders } from '@/lib/headerDedupe'
import type { EndpointAuthType } from '@/types/endpoint'
import { resolveJsonPath } from '@/lib/jsonPath'
import { useExecutionStore } from '@/stores/executionStore'
import { useJournalStore } from '@/stores/journalStore'
import { useCreateRequestHistoryEntry } from '@/features/history/queries/useRequestHistory'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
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
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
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

  const execute = useCallback(async () => {
    if (!draft || isLoading) return

    setLoading(tabId)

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
    // 'inherit' resolves to the project's default auth configuration.
    const effectiveType = authType === 'inherit' ? (projectDefaultAuthType ?? 'none') : authType
    const effectiveConfig = authType === 'inherit' ? projectDefaultAuthConfig : authConfig
    if (effectiveType && effectiveType !== 'none' && effectiveType !== 'inherit' && !hasAuthHeader) {
      const config: AuthConfig = effectiveConfig ?? { type: effectiveType }
      const injected = buildAuthHeaders(config, flatVariableMap)
      Object.assign(headers, injected)
    }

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
      headers['Content-Type'] = 'application/json'
    }

    // Endpoint-specific header keys (any state) suppress matching project defaults.
    // Dedup first so a duplicate project-default row (Phase 6.2 P0-2) can't put the
    // same header key on the wire twice.
    const draftHeaderKeys = new Set(
      draft.headers.filter((h) => h.key.trim()).map((h) => h.key.trim().toLowerCase()),
    )
    for (const ph of dedupeProjectDefaultHeaders(projectDefaultHeaders)) {
      if (disabledProjectHeaders.includes(ph.id)) continue
      const key = ph.key.trim()
      if (key && !draftHeaderKeys.has(key.toLowerCase())) {
        headers[key] = interpolate(ph.value, scopes)
      }
    }

    for (const h of draft.headers) {
      if (h.enabled && h.key.trim()) {
        headers[h.key.trim()] = interpolate(h.value, scopes)
      }
    }

    const rawUrl = interpolate(draft.url, scopes)
    // Resolve base URL: env `baseUrl` variable takes precedence over project.base_url.
    // Interpolate so a project base URL like `https://{{env}}.example.com` resolves
    // its embedded variable segments the same way headers/params/body already do.
    const envBaseUrl = flatVariableMap['baseUrl'] ?? ''
    const effectiveBase = interpolate(envBaseUrl || projectBaseUrl, scopes)
    let resolvedUrl = effectiveBase && !rawUrl.match(/^https?:\/\//)
      ? combineBaseAndPath(effectiveBase, rawUrl)
      : rawUrl

    // Append enabled query params from endpoint definition
    const enabledParams = (queryParams ?? []).filter((p) => p.enabled && p.key.trim())
    if (enabledParams.length > 0) {
      const separator = resolvedUrl.includes('?') ? '&' : '?'
      const qs = enabledParams
        .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(interpolate(p.value, scopes))}`)
        .join('&')
      resolvedUrl = resolvedUrl + separator + qs
    }
    const resolvedBody = effectiveBody ? interpolate(effectiveBody, scopes) : null

    const request: ExecutionRequest = {
      method: draft.method,
      url: resolvedUrl,
      headers,
      body: resolvedBody,
    }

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
        method: draft.method,
        url: resolvedUrl,
        request_headers: headers,
        request_body: resolvedBody,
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
        method: draft.method,
        url: resolvedUrl,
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
    draft,
    bodyMode,
    formRows,
    isLoading,
    tabId,
    globalVariables,
    sessionOverrides,
    selectedProjectId,
    projectVarRows,
    activeEnvironmentId,
    envVarRows,
    projectDefaultHeaders,
    disabledProjectHeaders,
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    endpointName,
    endpointId,
    projectBaseUrl,
    queryParams,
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

  return { execute, isLoading, status }
}
