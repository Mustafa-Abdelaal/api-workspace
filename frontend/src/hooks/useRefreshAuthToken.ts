import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { interpolate, buildVariableMap, resolveEffectiveBaseUrl, unwrapVariableKey } from '@/lib/interpolation'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { dispatch } from '@/lib/requestDispatcher'
import { resolveJsonPath } from '@/lib/jsonPath'
import { dedupeProjectDefaultHeaders, setHeader } from '@/lib/headerDedupe'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { canWriteSharedVariables, findCachedOverride, upsertVariableOverrideIn } from '@/features/variables/queries/usePersonalVariables'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import type { EnvironmentAuthConfig } from '@/types/variable'

/** `personal`: the token went to the user's own override, not the shared environment variable. */
export type RefreshAuthTokenResult = { ok: true; personal: boolean } | { ok: false; error: string }

interface UseRefreshAuthTokenOptions {
  projectId: string | null
  environmentId: string | null
  projectBaseUrl?: string
  authConfig: EnvironmentAuthConfig | null | undefined
}

/**
 * Dispatches a login POST built entirely from the auth config's own fields —
 * the login endpoint only supplies method/path, never a saved example — with
 * a JSON body resolved from the config's own username/password templates,
 * keyed by the config's own `username_field`/`password_field` (some login
 * endpoints expect `email`/`identifier`/etc. instead of `username`), extracts
 * the token at `token_path`, and writes it into the active environment's
 * `token_variable_key` variable — or into the user's own override for that key when
 * the login was made with the user's own (overridden) credentials, so a token issued
 * for their personal account is never published to the shared environment variable
 * every other project member sends with.
 */

const VARIABLE_REF_RE = /\{\{\s*([^{}]+?)\s*\}\}/g

/** Whether `template` references any key present in `scope`. */
function referencesAny(template: string | null | undefined, scope: Record<string, string>): boolean {
  if (!template) return false
  for (const match of template.matchAll(VARIABLE_REF_RE)) {
    if (match[1] in scope) return true
  }
  return false
}
export function useRefreshAuthToken({
  projectId,
  environmentId,
  projectBaseUrl = '',
  authConfig,
}: UseRefreshAuthTokenOptions) {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const queryClient = useQueryClient()
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)

  const { data: endpoints } = useEndpointList(projectId ?? '')
  const loginEndpoint = endpoints?.find((e) => e.id === authConfig?.login_endpoint_id) ?? null

  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(projectId ?? '')
  const upsertEnvVariable = useUpsertEnvironmentVariable(environmentId, projectId)

  // Resolves with whether the refresh actually landed a fresh token, and why not — lets a
  // caller like useExecuteRequest's auto-refresh-and-retry, or a Workflow run's pre-flight
  // (which names the reason in its blocked banner), compose this programmatically instead
  // of only polling `error`/`isPending` from a button click.
  const refreshWithResult = useCallback(async (): Promise<RefreshAuthTokenResult> => {
    const fail = (message: string): RefreshAuthTokenResult => {
      setError(message)
      return { ok: false, error: message }
    }
    if (!authConfig?.login_endpoint_id || !loginEndpoint) return fail('Select a login endpoint first')
    if (!authConfig.token_path?.trim()) return fail('Set a response token path first')

    setIsPending(true)
    setError(null)

    try {
      const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const scopes = [sessionOverrides, overrideScope, envScope, projectScope, globalScope]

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
      const body = JSON.stringify({
        [authConfig.username_field || 'username']: interpolate(authConfig.username ?? '', scopes),
        [authConfig.password_field || 'password']: interpolate(authConfig.password ?? '', scopes),
      })

      const result = await dispatch({ method, url: resolvedUrl, headers, body })

      if (result.response.status === 0 || result.response.status >= 400) {
        return fail(`Login request failed (${result.response.status || 'network error'})`)
      }

      let parsedBody: unknown = null
      try {
        parsedBody = JSON.parse(result.response.body)
      } catch {
        return fail('Login response is not valid JSON')
      }

      const token = resolveJsonPath(parsedBody, authConfig.token_path)
      if (token === null) return fail(`Path "${authConfig.token_path}" not found in response`)

      // `token_variable_key` is a variable *name*, but its editor is a `VariableInput` with
      // suggestions, so an already-saved config may hold `{{token}}` (audit F-A2/F-A5).
      const tokenKey = unwrapVariableKey(authConfig.token_variable_key)
      const loggedInWithOwnCredentials =
        referencesAny(authConfig.username, overrideScope) || referencesAny(authConfig.password, overrideScope)
      if (loggedInWithOwnCredentials && projectId) {
        // In this environment's own override (ADR 036 §4): a token is only good where it was issued.
        await upsertVariableOverrideIn(queryClient, projectId, tokenKey, token, environmentId)
        return { ok: true, personal: true }
      }
      // Still lands in the user's override if they've already overridden the token
      // key itself, or may not edit the project — the same rules useUpsertEnvironmentVariable applies.
      const personal = !!projectId && (
        !!findCachedOverride(queryClient, projectId, tokenKey, environmentId) ||
        !canWriteSharedVariables(queryClient, projectId)
      )
      await upsertEnvVariable.mutateAsync({ key: tokenKey, value: token })
      return { ok: true, personal }
    } catch (err) {
      return fail(err instanceof Error ? err.message : 'Token refresh failed')
    } finally {
      setIsPending(false)
    }
  }, [
    authConfig,
    loginEndpoint,
    envVarRows,
    projectVarRows,
    projectDefaultHeaders,
    globalScope,
    overrideScope,
    sessionOverrides,
    projectBaseUrl,
    projectId,
    environmentId,
    queryClient,
    upsertEnvVariable,
  ])

  const refresh = useCallback(async (): Promise<boolean> => (await refreshWithResult()).ok, [refreshWithResult])

  return { refresh, refreshWithResult, isPending, error }
}
