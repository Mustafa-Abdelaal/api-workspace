import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { interpolate, buildEnvironmentScope, buildVariableMap, resolveEffectiveBaseUrl, unwrapVariableKey } from '@/lib/interpolation'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { dispatch } from '@/lib/requestDispatcher'
import { resolveJsonPath } from '@/lib/jsonPath'
import { dedupeProjectDefaultHeaders, setHeader } from '@/lib/headerDedupe'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { upsertVariableOverrideIn } from '@/features/variables/queries/usePersonalVariables'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { targetEnvironmentScopes } from '@/lib/targetEnvironment'
import { loginFailureKey, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import type { AuthLogin } from '@/types/authArea'

export type RefreshAuthTokenResult = { ok: true } | { ok: false; error: string }

/** A login's automation fields (ADR 016, on each login since ADR 039). */
export type LoginAutomationConfig = Pick<
  AuthLogin,
  'login_endpoint_id' | 'token_path' | 'username' | 'password' | 'username_field' | 'password_field' | 'token_variable_key'
> & Partial<Pick<AuthLogin, 'id' | 'extra_fields'>>

interface UseRefreshAuthTokenOptions {
  projectId: string | null
  environmentId: string | null
  projectBaseUrl?: string
  /** The login `refresh()` logs in with; `refreshWithResult(login)` can name another one. */
  authConfig: LoginAutomationConfig | null | undefined
  /** Set when `environmentId` is not the selected environment: these names resolve only from its own values. */
  isTokenKey?: (key: string) => boolean
}

/**
 * Dispatches a login POST built entirely from the login's own fields —
 * the login endpoint only supplies method/path, never a saved example — with
 * a JSON body resolved from the login's own username/password templates,
 * keyed by its own `username_field`/`password_field` (some login
 * endpoints expect `email`/`identifier`/etc. instead of `username`) plus the login's fixed
 * `extra_fields` (e.g. `device_name`), extracts
 * the token at `token_path`, and writes it into the logged-in person's own override of
 * `token_variable_key` for the active environment, whatever their rights (ADR 039 §4): one
 * person's login never changes what teammates send. A shared value of that variable stays
 * underneath as a fallback.
 */
/** A failed login response's `message` field (Laravel's and most APIs' shape), if it has one. */
function loginFailureMessage(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body)
    const message = parsed && typeof parsed === 'object' ? (parsed as { message?: unknown }).message : null
    return typeof message === 'string' && message.trim() ? message.trim() : null
  } catch {
    return null
  }
}

export function useRefreshAuthToken({
  projectId,
  environmentId,
  projectBaseUrl = '',
  authConfig,
  isTokenKey,
}: UseRefreshAuthTokenOptions) {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const queryClient = useQueryClient()
  // The overrides of the environment being logged in to, which is not always the selected one.
  const { globalScope, overrideScope, overrideRows } = usePersonalVariableScopes(projectId, environmentId)

  const { data: endpoints } = useEndpointList(projectId ?? '')

  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(projectId ?? '')

  // Resolves with whether the refresh actually landed a fresh token, and why not — lets a
  // caller like useExecuteRequest's auto-refresh-and-retry, or a Workflow run's pre-flight
  // (which names the reason in its blocked banner), compose this programmatically instead
  // of only polling `error`/`isPending` from a button click.
  const refreshWithResult = useCallback(async (
    login: LoginAutomationConfig | null | undefined = authConfig,
  ): Promise<RefreshAuthTokenResult> => {
    // Every attempt, whoever starts it (Send, a 401 retry, a Workflow run, Refresh Token, the switcher),
    // sets the login's status the top-bar switcher shows for this environment (ADR 039 §6).
    const record = (error: string | null) => {
      if (login?.id) useLoginSwitchStore.getState().setFailure(loginFailureKey(login.id, environmentId), error)
    }
    const fail = (message: string): RefreshAuthTokenResult => {
      setError(message)
      record(message)
      return { ok: false, error: message }
    }
    const loginEndpoint = endpoints?.find((e) => e.id === login?.login_endpoint_id) ?? null
    if (!login?.login_endpoint_id || !loginEndpoint) return fail('Select a login endpoint first')
    if (!login.token_path?.trim()) return fail('Set a response token path first')

    setIsPending(true)
    setError(null)

    try {
      const envScope = buildEnvironmentScope(envVarRows, projectVarRows)
      const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const scopes = isTokenKey && environmentId
        ? targetEnvironmentScopes({ session: sessionOverrides, overrideRows, environmentId, environment: envScope, project: projectScope, global: globalScope }, isTokenKey)
        : [sessionOverrides, overrideScope, envScope, projectScope, globalScope]

      const method = loginEndpoint.method
      const rawUrl = interpolate(loginEndpoint.path, scopes)
      const resolvedBase = resolveEffectiveBaseUrl(projectBaseUrl, scopes)
      const resolvedUrl = /^https?:\/\//.test(rawUrl) ? rawUrl : combineBaseAndPath(resolvedBase, rawUrl)

      // Project defaults first, then the request's own fixed headers — mirrors
      // useExecuteRequest.ts's precedence (F-A6: this request used to skip project
      // defaults entirely, so a project-wide header like `X-Tenant-Id` never reached
      // the one dispatch path that exists specifically to hit an external auth server).
      const headers: Record<string, string> = {}
      for (const ph of dedupeProjectDefaultHeaders(projectDefaultHeaders)) {
        const key = ph.key.trim()
        if (key) setHeader(headers, key, interpolate(ph.value, scopes))
      }
      setHeader(headers, 'Content-Type', 'application/json')
      setHeader(headers, 'Accept', 'application/json')
      const payload: Record<string, string> = {}
      // The fixed extra fields first, so the username and password always win a (server-refused) clash.
      for (const field of login.extra_fields ?? []) {
        const key = field.key.trim()
        if (key) payload[key] = interpolate(field.value, scopes)
      }
      payload[login.username_field || 'username'] = interpolate(login.username ?? '', scopes)
      payload[login.password_field || 'password'] = interpolate(login.password ?? '', scopes)
      const body = JSON.stringify(payload)

      const result = await dispatch({ method, url: resolvedUrl, headers, body })

      if (result.response.status === 0 || result.response.status >= 400) {
        // The response's own `message`, when it has one, says why (ADR 039 §5).
        const message = loginFailureMessage(result.response.body)
        return fail(`Login request failed (${result.response.status || 'network error'})${message ? `: ${message}` : ''}`)
      }

      let parsedBody: unknown = null
      try {
        parsedBody = JSON.parse(result.response.body)
      } catch {
        return fail('Login response is not valid JSON')
      }

      const token = resolveJsonPath(parsedBody, login.token_path)
      if (token === null) return fail(`Path "${login.token_path}" not found in response`)

      // `token_variable_key` is a variable *name*, but its editor is a `VariableInput` with
      // suggestions, so an already-saved config may hold `{{token}}` (audit F-A2/F-A5).
      const tokenKey = unwrapVariableKey(login.token_variable_key)
      if (!projectId) return fail('Pick a project first')
      // In this environment's own override (ADR 036 §4): a token is only good where it was issued.
      await upsertVariableOverrideIn(queryClient, projectId, tokenKey, token, environmentId)
      record(null)
      return { ok: true }
    } catch (err) {
      return fail(err instanceof Error ? err.message : 'Token refresh failed')
    } finally {
      setIsPending(false)
    }
  }, [
    authConfig,
    endpoints,
    envVarRows,
    projectVarRows,
    projectDefaultHeaders,
    globalScope,
    overrideScope,
    overrideRows,
    isTokenKey,
    sessionOverrides,
    projectBaseUrl,
    projectId,
    environmentId,
    queryClient,
  ])

  const refresh = useCallback(async (): Promise<boolean> => (await refreshWithResult()).ok, [refreshWithResult])

  return { refresh, refreshWithResult, isPending, error }
}
