import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { buildVariableMap } from '@/lib/interpolation'
import { dispatch } from '@/lib/requestDispatcher'
import { redactTokenExchange } from '@/lib/headerDedupe'
import { buildClientCredentialsTokenRequest, oauth2TokenVariable, parseTokenResponse } from '@/lib/oauth2'
import type { AuthConfig } from '@/lib/authInjector'
import { createRequestHistoryEntry } from '@/features/history/api'
import { requestHistoryQueryKey } from '@/features/history/queries/useRequestHistory'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { deleteVariableOverride } from '@/features/variables/api'
import {
  findCachedOverride,
  upsertVariableOverride,
  variableOverrideQueryKey,
} from '@/features/variables/queries/usePersonalVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useJournalStore } from '@/stores/journalStore'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import type { VariableOverride } from '@/types/variable'

export type OAuth2FetchResult = { ok: true } | { ok: false; error: string }

interface UseOAuth2TokenOptions {
  projectId: string | null
  /** The endpoint whose History records the token request; `null` records it in the
   *  client-only journal instead (Default Auth, scratchpad) — ADR 026 §7. */
  endpointId: string | null
}

/**
 * Fetches an OAuth2 Client Credentials token through the client dispatcher and writes
 * it to the user's personal override for the config's token variable in this project
 * (ADR 026 §2, §6). The token request is recorded with its secrets masked in the
 * endpoint's History, or unmasked in the client-only journal when there's no endpoint.
 */
export function useOAuth2Token({ projectId, endpointId }: UseOAuth2TokenOptions) {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const queryClient = useQueryClient()
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const { environmentId } = useGoverningEnvironment(projectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)
  const addJournalEntry = useJournalStore((s) => s.addEntry)

  const recordTokenRequest = useCallback(async (request: ExecutionRequest, response: ExecutionResponse) => {
    if (endpointId) {
      const shared = redactTokenExchange(request, response)
      try {
        await createRequestHistoryEntry(endpointId, {
          kind: 'oauth2_token',
          method: request.method,
          url: request.url,
          request_headers: shared.request.headers,
          request_body: shared.request.body,
          response_status_code: response.status,
          response_headers: response.headers,
          response_body: shared.response.body,
          duration_ms: response.durationMs,
        })
        void queryClient.invalidateQueries({ queryKey: requestHistoryQueryKey(endpointId) })
      } catch {
        // History is a record, not part of the fetch — a failed write never fails the token.
      }
      return
    }
    addJournalEntry({
      id: crypto.randomUUID(),
      kind: 'oauth2_token',
      endpointName: null,
      endpointId: null,
      method: request.method,
      url: request.url,
      status: response.status,
      durationMs: response.durationMs,
      timestamp: new Date().toISOString(),
      request,
      response,
    })
  }, [endpointId, queryClient, addJournalEntry])

  const fetchToken = useCallback(async (config: AuthConfig): Promise<OAuth2FetchResult> => {
    const fail = (message: string): OAuth2FetchResult => {
      setError(message)
      return { ok: false, error: message }
    }
    if (!projectId) return fail('Open a project first — the token is stored in your override for it')

    const scopes = [
      sessionOverrides,
      overrideScope,
      buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      globalScope,
    ]
    const built = buildClientCredentialsTokenRequest(config, scopes)
    if (!built.ok) return fail(built.error)

    setIsPending(true)
    setError(null)
    try {
      const result = await dispatch(built.request)
      await recordTokenRequest(built.request, result.response)

      const parsed = parseTokenResponse(result.response)
      if (!parsed.ok) return fail(parsed.error)

      await upsertVariableOverride(queryClient, projectId, oauth2TokenVariable(config), parsed.token)
      return { ok: true }
    } catch (err) {
      return fail(err instanceof Error ? err.message : 'Token request failed')
    } finally {
      setIsPending(false)
    }
  }, [projectId, sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope, recordTokenRequest, queryClient])

  /** Deletes the stored token (the user's override) so the next Send fetches a new one. */
  const clearToken = useCallback(async (config: AuthConfig) => {
    if (!projectId) return
    const existing = findCachedOverride(queryClient, projectId, oauth2TokenVariable(config))
    if (!existing) return
    setError(null)
    try {
      await deleteVariableOverride(existing.id)
      queryClient.setQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId), (old) =>
        old?.filter((o) => o.id !== existing.id),
      )
      void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear the token')
    }
  }, [projectId, queryClient])

  /** The token currently stored in the user's override, if any. */
  const storedToken = useCallback(
    (config: AuthConfig): string | null => overrideScope[oauth2TokenVariable(config)] ?? null,
    [overrideScope],
  )

  return { fetchToken, clearToken, storedToken, isPending, error }
}
