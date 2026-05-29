import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import { buildAuthHeaders } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { resolveJsonPath } from '@/lib/jsonPath'
import { useExecutionStore } from '@/stores/executionStore'
import { useJournalStore } from '@/stores/journalStore'
import type { ExecutionRequest } from '@/types/execution'
import type { ChainRule } from '@/types/chain'

const EMPTY_CHAIN_RULES: ChainRule[] = []

interface UseExecuteRequestOptions {
  authRequired?: boolean
  endpointName?: string | null
}

export function useExecuteRequest(tabId: string, options: UseExecuteRequestOptions = {}) {
  const { authRequired, endpointName } = options

  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const globalVariables = useUIStore((s) => s.globalVariables)
  const setResponseResult = useUIStore((s) => s.setResponseResult)
  const setRequestLoading = useUIStore((s) => s.setRequestLoading)
  const chainRules = useUIStore((s) => s.chainRules[tabId] ?? EMPTY_CHAIN_RULES)
  const upsertGlobalVariable = useUIStore((s) => s.upsertGlobalVariable)
  const upsertProjectVariable = useUIStore((s) => s.upsertProjectVariable)
  const upsertEnvVariable = useUIStore((s) => s.upsertEnvVariable)

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const allProjectVariables = useUIStore((s) => s.projectVariables)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const environments = useUIStore((s) => s.environments)

  const setLoading = useExecutionStore((s) => s.setLoading)
  const setSuccess = useExecutionStore((s) => s.setSuccess)
  const setError = useExecutionStore((s) => s.setError)
  const tabExecution = useExecutionStore((s) => s.tabs[tabId])

  const addEntry = useJournalStore((s) => s.addEntry)

  const isLoading = tabExecution?.status === 'loading'
  const status = tabExecution?.status ?? 'idle'

  const execute = useCallback(async () => {
    if (!draft || isLoading) return

    setLoading(tabId)
    setRequestLoading(tabId, true)

    // Scope resolution order: Active Environment → Project → Global
    const activeEnv = environments.find((e) => e.id === activeEnvironmentId)
    const envScope = buildVariableMap(activeEnv?.variables ?? [])
    const projectScope = buildVariableMap(
      selectedProjectId ? (allProjectVariables[selectedProjectId] ?? []) : [],
    )
    const globalScope = buildVariableMap(globalVariables)
    const scopes = [envScope, projectScope, globalScope]

    // globalScope is used for auth injection (highest-priority key wins at runtime)
    const flatVariableMap = { ...globalScope, ...projectScope, ...envScope }

    const headers: Record<string, string> = {}

    const hasAuthHeader = draft.headers.some(
      (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization',
    )
    if (authRequired && !hasAuthHeader) {
      const injected = buildAuthHeaders({ type: 'bearer' }, flatVariableMap)
      Object.assign(headers, injected)
    }

    if (BODY_METHODS.has(draft.method) && draft.body.trim()) {
      headers['Content-Type'] = 'application/json'
    }

    for (const h of draft.headers) {
      if (h.enabled && h.key.trim()) {
        headers[h.key.trim()] = interpolate(h.value, scopes)
      }
    }

    const resolvedUrl = interpolate(draft.url, scopes)
    const resolvedBody =
      BODY_METHODS.has(draft.method) && draft.body.trim()
        ? interpolate(draft.body, scopes)
        : null

    const request: ExecutionRequest = {
      method: draft.method,
      url: resolvedUrl,
      headers,
      body: resolvedBody,
    }

    const result = await dispatch(request)

    setResponseResult(tabId, result.response)
    setRequestLoading(tabId, false)

    if (result.response.status === 0) {
      setError(tabId, result.response.statusText)
    } else {
      setSuccess(tabId, result.response)
    }

    addEntry({
      id: crypto.randomUUID(),
      endpointName: endpointName ?? null,
      method: draft.method,
      url: resolvedUrl,
      status: result.response.status,
      durationMs: result.response.durationMs,
      timestamp: new Date().toISOString(),
      request,
      response: result.response,
    })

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
          } else if (rule.scope === 'project' && selectedProjectId) {
            upsertProjectVariable(selectedProjectId, key, extracted)
          } else if (rule.scope === 'env' && activeEnvironmentId) {
            upsertEnvVariable(activeEnvironmentId, key, extracted)
          }
        }
      }
    }
  }, [
    draft,
    isLoading,
    tabId,
    globalVariables,
    selectedProjectId,
    allProjectVariables,
    activeEnvironmentId,
    environments,
    authRequired,
    endpointName,
    chainRules,
    setResponseResult,
    setRequestLoading,
    setLoading,
    setSuccess,
    setError,
    addEntry,
    upsertGlobalVariable,
    upsertProjectVariable,
    upsertEnvVariable,
  ])

  return { execute, isLoading, status }
}
