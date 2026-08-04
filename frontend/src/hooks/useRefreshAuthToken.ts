import { useCallback, useState } from 'react'
import { useUIStore } from '@/lib/store'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { dispatch } from '@/lib/requestDispatcher'
import { resolveJsonPath } from '@/lib/jsonPath'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useExampleList } from '@/features/examples/queries/useExampleList'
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
 * Dispatches the configured login endpoint's saved example request — with the
 * Auth tab's own independent username/password substituted ahead of every
 * other variable scope — extracts the token at `token_path`, and writes it
 * into the active environment's `token_variable_key` variable.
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

  const { data: examples } = useExampleList(authConfig?.login_endpoint_id)
  const firstExample = examples && examples.length > 0 ? examples[0] : null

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
      // Highest-priority scope first: the auth tab's own username/password beat an
      // environment variable of the same name, decoupling this from the login
      // endpoint's normal draft/body state per the founder's ask.
      const overrideScope = {
        username: authConfig.username ?? '',
        password: authConfig.password ?? '',
      }
      const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
      const globalScope = buildVariableMap(globalVariables)
      const scopes = [overrideScope, sessionOverrides, envScope, projectScope, globalScope]

      const method = firstExample?.request_method ?? loginEndpoint.method
      const rawUrl = interpolate(firstExample?.request_url ?? loginEndpoint.path, scopes)
      const resolvedBase = interpolate(projectBaseUrl, scopes)
      const resolvedUrl = /^https?:\/\//.test(rawUrl) ? rawUrl : combineBaseAndPath(resolvedBase, rawUrl)

      const headers: Record<string, string> = {}
      for (const [key, value] of Object.entries(firstExample?.request_headers ?? {})) {
        headers[key] = interpolate(value, scopes)
      }

      let body: string | null = null
      if (firstExample?.request_body) {
        headers['Content-Type'] ??= 'application/json'
        body = interpolate(JSON.stringify(firstExample.request_body), scopes)
      }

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

      await upsertEnvVariable.mutateAsync({ key: authConfig.token_variable_key, value: token })
    } finally {
      setIsPending(false)
    }
  }, [
    authConfig,
    loginEndpoint,
    firstExample,
    envVarRows,
    projectVarRows,
    globalVariables,
    sessionOverrides,
    projectBaseUrl,
    upsertEnvVariable,
  ])

  return { refresh, isPending, error }
}
