import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { buildEnvironmentScope, buildVariableMap } from '@/lib/interpolation'
import { dispatch, DISPATCH_CANCELLED_MESSAGE } from '@/lib/requestDispatcher'
import { redactSharedResponseHeaders, redactTokenExchange } from '@/lib/headerDedupe'
import {
  beginAuthorizationCodeFlow,
  buildClientCredentialsTokenRequest,
  isAuthorizationCode,
  oauth2TokenVariable,
  parseTokenResponse,
} from '@/lib/oauth2'
import { authorize, canCancelAuthorization, cancelAuthorization, oauth2RedirectUri } from '@/lib/oauth2Authorize'
import type { AuthConfig } from '@/lib/authInjector'
import { createRequestHistoryEntry } from '@/features/history/api'
import { requestHistoryQueryKey } from '@/features/history/queries/useRequestHistory'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { deleteVariableOverride } from '@/features/variables/api'
import {
  findCachedOverrideIn,
  upsertVariableOverrideIn,
  variableOverrideQueryKey,
} from '@/features/variables/queries/usePersonalVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { targetEnvironmentScopes } from '@/lib/targetEnvironment'
import { useJournalStore } from '@/stores/journalStore'
import { useOAuth2SignInStore } from '@/stores/oauth2SignInStore'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import type { VariableOverride } from '@/types/variable'

export type OAuth2FetchResult = { ok: true } | { ok: false; error: string }

interface UseOAuth2TokenOptions {
  projectId: string | null
  /** The endpoint whose History records the token request; `null` records it in the
   *  client-only journal instead (Default Auth, scratchpad) — ADR 026 §7. */
  endpointId: string | null
  /** An environment other than the selected one to get the token for, with the names that resolve only from its own values. */
  targetEnvironmentId?: string
  isTokenKey?: (key: string) => boolean
}

/**
 * Fetches an OAuth2 token through the client dispatcher and writes it to the user's
 * personal override for the config's token variable in this project (ADR 026 §2, §6).
 * Client Credentials posts straight to the token URL; Authorization Code first has the
 * user sign in with the provider (§5), then redeems the code with its PKCE verifier. The
 * token request is recorded with its secrets masked in the endpoint's History, or unmasked
 * in the client-only journal when there's no endpoint. Aborting `signal` (Send's Stop) ends the
 * fetch without a token, an error or a History entry.
 */
export function useOAuth2Token({ projectId, endpointId, targetEnvironmentId, isTokenKey }: UseOAuth2TokenOptions) {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const queryClient = useQueryClient()
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const { environmentId } = useGoverningEnvironment(projectId, targetEnvironmentId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { globalScope, overrideScope, overrideRows } = usePersonalVariableScopes(projectId, targetEnvironmentId)
  const addJournalEntry = useJournalStore((s) => s.addEntry)
  const startSignIn = useOAuth2SignInStore((s) => s.startSignIn)
  const endSignIn = useOAuth2SignInStore((s) => s.endSignIn)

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
          response_headers: redactSharedResponseHeaders(response.headers, []),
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

  const fetchToken = useCallback(async (config: AuthConfig, signal?: AbortSignal): Promise<OAuth2FetchResult> => {
    const fail = (message: string): OAuth2FetchResult => {
      setError(message)
      return { ok: false, error: message }
    }
    // A stopped fetch is not a failure: no error shown, nothing recorded.
    const stopped = (): OAuth2FetchResult => ({ ok: false, error: DISPATCH_CANCELLED_MESSAGE })
    if (!projectId) return fail('Open a project first — the token is stored in your override for it')

    const envScope = buildEnvironmentScope(envVarRows, projectVarRows)
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const scopes = isTokenKey && environmentId
      ? targetEnvironmentScopes({ session: sessionOverrides, overrideRows, environmentId, environment: envScope, project: projectScope, global: globalScope }, isTokenKey)
      : [sessionOverrides, overrideScope, envScope, projectScope, globalScope]

    setIsPending(true)
    setError(null)
    // Stop also ends a sign-in still waiting — in the browser only, where the app can cancel it
    // (on desktop closing the sign-in window is the cancel, and nothing is sent after it).
    let signingIn = false
    const onAbort = () => {
      if (signingIn && canCancelAuthorization()) cancelAuthorization()
    }
    signal?.addEventListener('abort', onAbort)
    try {
      let request: ExecutionRequest
      if (isAuthorizationCode(config)) {
        const begun = await beginAuthorizationCodeFlow(config, scopes, oauth2RedirectUri())
        if (!begun.ok) return fail(begun.error)
        const { state } = begun.flow
        startSignIn(state)
        signingIn = true
        const signedIn = await authorize(begun.flow.authorizationUrl, state).finally(() => {
          signingIn = false
          endSignIn(state)
        })
        if (signal?.aborted) return stopped()
        if (!signedIn.ok) return fail(signedIn.error)
        request = begun.flow.tokenRequest(signedIn.code)
      } else {
        const built = buildClientCredentialsTokenRequest(config, scopes)
        if (!built.ok) return fail(built.error)
        request = built.request
      }

      if (signal?.aborted) return stopped()
      const result = await dispatch(request, { signal })
      if (signal?.aborted) return stopped()
      await recordTokenRequest(request, result.response)

      const parsed = parseTokenResponse(result.response)
      if (!parsed.ok) return fail(parsed.error)

      // In this environment's own override (ADR 036 §4): a token is only good where it was issued.
      await upsertVariableOverrideIn(queryClient, projectId, oauth2TokenVariable(config), parsed.token, environmentId)
      return { ok: true }
    } catch (err) {
      return fail(err instanceof Error ? err.message : 'Token request failed')
    } finally {
      signal?.removeEventListener('abort', onAbort)
      setIsPending(false)
    }
  }, [projectId, environmentId, sessionOverrides, overrideScope, overrideRows, isTokenKey, envVarRows, projectVarRows, globalScope, recordTokenRequest, queryClient, startSignIn, endSignIn])

  /** Deletes the stored token (the user's override) so the next Send fetches a new one: this
   *  environment's own row and the all-environments one. A token stored for all environments
   *  before tokens became per-environment (ADR 036 §4) would otherwise come back as the token. */
  const clearToken = useCallback(async (config: AuthConfig) => {
    if (!projectId) return
    const key = oauth2TokenVariable(config)
    const rows = [
      environmentId ? findCachedOverrideIn(queryClient, projectId, key, environmentId) : undefined,
      findCachedOverrideIn(queryClient, projectId, key, null),
    ].filter((row): row is VariableOverride => row !== undefined)
    if (rows.length === 0) return
    setError(null)
    try {
      await Promise.all(rows.map((row) => deleteVariableOverride(row.id)))
      const deleted = new Set(rows.map((row) => row.id))
      queryClient.setQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId), (old) =>
        old?.filter((o) => !deleted.has(o.id)),
      )
      void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear the token')
    }
  }, [projectId, environmentId, queryClient])

  /** The token currently stored in the user's override, if any. */
  const storedToken = useCallback(
    (config: AuthConfig): string | null => overrideScope[oauth2TokenVariable(config)] ?? null,
    [overrideScope],
  )

  return { fetchToken, clearToken, storedToken, isPending, error }
}
