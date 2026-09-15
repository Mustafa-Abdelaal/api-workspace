import { useCallback, useState } from 'react'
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
import type { EnvironmentAuthConfig } from '@/types/variable'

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
 * `token_variable_key` variable.
 */
export function useRefreshAuthToken({
  projectId,
  environmentId,
  projectBaseUrl = '',
  authConfig,
}: UseRefreshAuthTokenOptions) {
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const globalVariables = useUIStore((s) => s.globalVariables)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)

  const { data: endpoints } = useEndpointList(projectId ?? '')
  const loginEndpoint = endpoints?.find((e) => e.id === authConfig?.login_endpoint_id) ?? null

  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(projectId ?? '')
  const upsertEnvVariable = useUpsertEnvironmentVariable(environmentId, projectId)

  // Returns whether the refresh actually landed a fresh token — lets a caller like
  // useExecuteRequest's auto-refresh-and-retry compose this programmatically instead
  // of only polling `error`/`isPending` from a button click.
  const refresh = useCallback(async (): Promise<boolean> => {
    if (!authConfig?.login_endpoint_id || !loginEndpoint) {
      setError('Select a login endpoint first')
      return false
    }
    if (!authConfig.token_path?.trim()) {
      setError('Set a response token path first')
      return false
    }

    setIsPending(true)
    setError(null)

    try {
      const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const globalScope = buildVariableMap(globalVariables)
      const scopes = [sessionOverrides, envScope, projectScope, globalScope]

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
        setError(`Login request failed (${result.response.status || 'network error'})`)
        return false
      }

      let parsedBody: unknown = null
      try {
        parsedBody = JSON.parse(result.response.body)
      } catch {
        setError('Login response is not valid JSON')
        return false
      }

      const token = resolveJsonPath(parsedBody, authConfig.token_path)
      if (token === null) {
        setError(`Path "${authConfig.token_path}" not found in response`)
        return false
      }

      // `token_variable_key` is a variable *name*, but its editor is a `VariableInput` with
      // suggestions, so an already-saved config may hold `{{token}}` (audit F-A2/F-A5).
      await upsertEnvVariable.mutateAsync({ key: unwrapVariableKey(authConfig.token_variable_key), value: token })
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Token refresh failed')
      return false
    } finally {
      setIsPending(false)
    }
  }, [
    authConfig,
    loginEndpoint,
    envVarRows,
    projectVarRows,
    projectDefaultHeaders,
    globalVariables,
    sessionOverrides,
    projectBaseUrl,
    upsertEnvVariable,
  ])

  return { refresh, isPending, error }
}
