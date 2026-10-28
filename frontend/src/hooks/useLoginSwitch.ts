import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import { useActivateAuthLogin, useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useInheritedAuthResolver } from '@/hooks/useInheritedAuth'
import { useOAuth2Token } from '@/hooks/useOAuth2Token'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useRefreshAuthToken, type RefreshAuthTokenResult } from '@/hooks/useRefreshAuthToken'
import { activeLoginOf, defaultLoginOf, hasLoginAutomation, loginAuthConfig, switcherArea } from '@/lib/authAreas'
import { buildVariableMap, unwrapVariableKey } from '@/lib/interpolation'
import { oauth2TokenVariable } from '@/lib/oauth2'
import { useUIStore } from '@/lib/store'
import { loginFailureKey, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import type { AuthLogin } from '@/types/authArea'

/** `hasLoginAutomation` without narrowing `login` away in its `else` branch. */
const logsInByItself = (login: AuthLogin) => hasLoginAutomation(login as AuthLogin | null)

/** A login's state for the active environment (ADR 039 §6); `null` for a login with fixed
 *  credentials (a typed Bearer token, Basic, API key), which has nothing to log in. */
export type LoginStatus = 'logged-in' | 'not-logged-in' | 'failed' | null

export const LOGIN_STATUS_LABEL: Record<Exclude<LoginStatus, null>, string> = {
  'logged-in': 'Logged in',
  'not-logged-in': 'Not logged in',
  failed: 'Failed',
}

/**
 * Switching logins (ADR 039 §5): picking a login whose token is empty for the active environment
 * logs in first, through the client dispatcher, and only then makes it the person's active login
 * in its area. A failed login leaves the previous one active and says why. Shared by the top-bar
 * switcher, its shortcut and the command palette, so they behave the same.
 */
export function useLoginSwitch(projectId: string | null) {
  const id = projectId ?? ''
  const { data: areas = [] } = useAuthAreas(id)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === projectId)
  const { environmentId } = useGoverningEnvironment(projectId)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(environmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const pendingLoginId = useLoginSwitchStore((s) => s.pendingLoginId)
  const failures = useLoginSwitchStore((s) => s.failures)
  const setPending = useLoginSwitchStore((s) => s.setPending)
  const setFailure = useLoginSwitchStore((s) => s.setFailure)

  // The area the switcher shows: the one whose login the active tab sends. An endpoint or Example
  // tab sends its endpoint's area, a scratchpad the default area's; any other tab (Settings, a
  // Workflow) shows the first area with several logins.
  const activeTab = useUIStore((s) => s.openTabs.find((t) => t.id === s.activeTabId))
  const resolveInherited = useInheritedAuthResolver(projectId)
  const tabArea =
    activeTab?.type === 'scratchpad'
      ? resolveInherited(null).area
      : activeTab && activeTab.projectId === projectId && (activeTab.type === 'endpoint' || activeTab.type === 'example')
        ? resolveInherited(activeTab.endpointId).area
        : null
  const shownArea = switcherArea(areas, tabArea)

  const { refreshWithResult } = useRefreshAuthToken({
    projectId,
    environmentId,
    projectBaseUrl: project?.base_url ?? '',
    authConfig: null,
  })
  // The token request goes to the client-only journal: a login isn't one endpoint's History.
  const { fetchToken } = useOAuth2Token({ projectId, endpointId: null })
  const activate = useActivateAuthLogin()

  const scopes = useMemo(() => [
    sessionOverrides,
    overrideScope,
    buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
    buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
    globalScope,
  ], [sessionOverrides, overrideScope, envVarRows, projectVarRows, globalScope])

  const defaultLoginId = defaultLoginOf(areas)?.id ?? null

  /** The variable a login's token lands in, or `null` when it logs nothing in. */
  const tokenKeyOf = useCallback((login: AuthLogin): string | null => {
    if (logsInByItself(login)) return unwrapVariableKey(login.token_variable_key)
    if (login.auth_type !== 'oauth2') return null
    const config = loginAuthConfig(login, login.id === defaultLoginId)
    return config ? oauth2TokenVariable(config) : null
  }, [defaultLoginId])

  const hasToken = useCallback((key: string) => {
    for (const scope of scopes) {
      if (key in scope) return !!scope[key].trim()
    }
    return false
  }, [scopes])

  const statusOf = useCallback((login: AuthLogin): LoginStatus => {
    const key = tokenKeyOf(login)
    if (!key) return null
    if (loginFailureKey(login.id, environmentId) in failures) return 'failed'
    return hasToken(key) ? 'logged-in' : 'not-logged-in'
  }, [tokenKeyOf, hasToken, failures, environmentId])

  /** Logs `login` in now, whatever its token holds (**Log in again**, or a switch that needs it). */
  const logIn = useCallback(async (login: AuthLogin): Promise<RefreshAuthTokenResult> => {
    const failureKey = loginFailureKey(login.id, environmentId)
    let result: RefreshAuthTokenResult = { ok: true }
    setPending(login.id)
    try {
      if (logsInByItself(login)) {
        // The token goes to the person's own override for one environment (ADR 039 §4).
        result = environmentId
          ? await refreshWithResult(login)
          : { ok: false, error: 'pick an environment in the top bar first: the token is kept per environment' }
      } else if (login.auth_type === 'oauth2') {
        const config = loginAuthConfig(login, login.id === defaultLoginId)
        if (config) result = await fetchToken(config)
      }
    } finally {
      setPending(null)
    }
    setFailure(failureKey, result.ok ? null : result.error)
    return result
  }, [environmentId, defaultLoginId, refreshWithResult, fetchToken, setPending, setFailure])

  /** Makes `login` the person's active login in its area, logging in first when its token is empty. */
  const switchTo = useCallback(async (login: AuthLogin): Promise<boolean> => {
    // One login at a time, whichever of the top bar, the palette or the shortcut starts it.
    if (useLoginSwitchStore.getState().pendingLoginId) return false
    const area = areas.find((a) => a.id === login.auth_area_id)
    if (!area) return false
    const previous = activeLoginOf(area)
    if (previous?.id === login.id) return true
    const key = tokenKeyOf(login)
    if (key && !hasToken(key)) {
      const result = await logIn(login)
      if (!result.ok) {
        toast.error(`Couldn't log in as ${login.name}: ${result.error}`, {
          description: previous ? `Still using ${previous.name}.` : undefined,
        })
        return false
      }
      toast.success(`Logged in as ${login.name}`)
    }
    try {
      await activate.mutateAsync(login.id)
      return true
    } catch {
      toast.error(`Couldn't switch to ${login.name}`, {
        description: previous ? `Still using ${previous.name}.` : undefined,
      })
      return false
    }
  }, [areas, tokenKeyOf, hasToken, logIn, activate])

  const logInAgain = useCallback(async (login: AuthLogin) => {
    const result = await logIn(login)
    if (result.ok) toast.success(`Logged in as ${login.name}`)
    else toast.error(`Couldn't log in as ${login.name}: ${result.error}`)
  }, [logIn])

  return { areas, shownArea, environmentId, statusOf, switchTo, logInAgain, pendingLoginId }
}
