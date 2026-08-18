import { useCallback, useState } from 'react'
import { useUIStore } from '@/lib/store'
import { interpolate, buildVariableMap, resolveEffectiveBaseUrl, unwrapVariableKey } from '@/lib/interpolation'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { dispatch } from '@/lib/requestDispatcher'
import { resolveJsonPath } from '@/lib/jsonPath'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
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
 * a `{ username, password }` JSON body resolved from the config's own
 * username/password templates, extracts the token at `token_path`, and
 * writes it into the active environment's `token_variable_key` variable.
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
  const upsertEnvVariable = useUpsertEnvironmentVariable(environmentId)

  const refresh = useCallback(async () => {
    if (!authConfig?.login_endpoint_id || !loginEndpoint) {
      setError('Select a login endpoint first')
      return
    }
    if (!authConfig.token_path?.trim()) {
      setError('Set a response token path first')
      return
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

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }
      const body = JSON.stringify({
        username: interpolate(authConfig.username ?? '', scopes),
        password: interpolate(authConfig.password ?? '', scopes),
      })

      const result = await dispatch({ method, url: resolvedUrl, headers, body })

      if (result.response.status === 0 || result.response.status >= 400) {
        setError(`Login request failed (${result.response.status || 'network error'})`)
        return
      }

      let parsedBody: unknown = null
      try {
        parsedBody = JSON.parse(result.response.body)
      } catch {
        setError('Login response is not valid JSON')
        return
      }

      const token = resolveJsonPath(parsedBody, authConfig.token_path)
      if (token === null) {
        setError(`Path "${authConfig.token_path}" not found in response`)
        return
      }

      // `token_variable_key` is a variable *name*, but its editor is a `VariableInput` with
      // suggestions, so an already-saved config may hold `{{token}}` (audit F-A2/F-A5).
      await upsertEnvVariable.mutateAsync({ key: unwrapVariableKey(authConfig.token_variable_key), value: token })
    } finally {
      setIsPending(false)
    }
  }, [
    authConfig,
    loginEndpoint,
    envVarRows,
    projectVarRows,
    globalVariables,
    sessionOverrides,
    projectBaseUrl,
    upsertEnvVariable,
  ])

  return { refresh, isPending, error }
}
