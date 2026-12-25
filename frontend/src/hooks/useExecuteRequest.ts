import { useCallback, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { formRowsToObject } from '@/lib/serializeBody'
import { interpolate, buildEnvironmentScope, buildVariableMap, buildOverrideMap, effectiveBaseUrlTemplate, resolveEffectiveBaseUrl, unwrapVariableKey } from '@/lib/interpolation'
import { authInjectionKeys, resolveEffectiveAuthConfig } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { rawQueryPairs } from '@/lib/historyRestore'
import { buildExecutionRequest, emptyVariableKeys } from '@/lib/buildExecutionRequest'
import type { BuiltExecutionRequest } from '@/lib/buildExecutionRequest'
import type { ExecutionRequest } from '@/types/execution'
import { normalizeHeaderKey, redactSharedRequest, redactSharedResponseHeaders } from '@/lib/headerDedupe'
import { holdsMaskedValue, maskEchoedValues, maskRetypedBodyFields, maskSentCredentialEchoes, maskRetypedUrlSegments, redactSharedRequestBody, redactSharedResponseBody, redactSharedUrl, referencedVariableValues, secretVariableValues, sentCredentialValues } from '@/lib/scenarioRunRedaction'
import { isAuthorizationCode, isClientCredentials, oauth2TokenVariable } from '@/lib/oauth2'
import { describeMissingHost, describeUnresolvedUrl } from '@/lib/urlTokens'
import { originKeyOf, ownTokenAuth, replacedHiddenHeaders, swapAddress, withoutReplacedQuery } from '@/lib/historySettings'
import { fillQuerySamples } from '@/lib/querySamples'
import type { AddressNote, HistoryAuthMode } from '@/lib/historySettings'
import type { EndpointAuthType, HttpMethod } from '@/types/endpoint'
import { resolveJsonPath } from '@/lib/jsonPath'
import { compareExecutionKey, useExecutionStore } from '@/stores/executionStore'
import { addressFollowsEnvironment, buildTokenKeyTest, targetEnvironmentScopes } from '@/lib/targetEnvironment'
import { authAreasQueryKey, useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { effectiveWaitSeconds } from '@/lib/waitTime'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { useJournalStore } from '@/stores/journalStore'
import { useCreateRequestHistoryEntry } from '@/features/history/queries/useRequestHistory'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import {
  useEnvironmentVariableList,
  useUpsertEnvironmentVariable,
  environmentVariableQueryKey,
} from '@/features/variables/queries/useEnvironments'
import { globalVariableQueryKey, useUpsertGlobalVariable, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { useRefreshAuthToken } from '@/hooks/useRefreshAuthToken'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { hasLoginAutomation as loginLogsIn } from '@/lib/authAreas'
import { useOAuth2Token } from '@/hooks/useOAuth2Token'
import type { ChainRule } from '@/types/chain'
import type { FormBodyRow, MultipartRow, RequestHeader } from '@/types/request'
import { binaryRowOf, missingFileMessage, newBinaryRow, recordedBinaryBody, recordedMultipartBody } from '@/lib/multipartBody'
import type { ProjectDefaultHeader } from '@/types/project'
import type { EnvironmentVariable, VariableOverride, ProjectVariable } from '@/types/variable'
import { parseJsonExact } from '@/lib/parseJsonExact'

// First scope in the array wins — mirrors buildRequest's own [session, overrides, env,
// project, global] precedence, used to check whether the Login-Token-Automation-managed
// variable currently has a real value before sending (see execute()'s pre-flight
// refresh below).
function resolveFromScopes(key: string, scopes: Record<string, string>[]): string {
  for (const scope of scopes) {
    if (key in scope) return scope[key]
  }
  return ''
}

interface FreshVariableRows {
  envVarRows?: EnvironmentVariable[]
  overrideRows?: VariableOverride[]
  /** Resolved ahead of every other scope, to see whether the request carries a variable at all. */
  probe?: Record<string, string>
}

/** Stands in for a login's token to see whether a request sends it (the Workflow runner's test). */
const LOGIN_TOKEN_PROBE = 'postboyLoginTokenProbe7f3a'

const EMPTY_CHAIN_RULES: ChainRule[] = []
const EMPTY_FORM_ROWS: FormBodyRow[] = []
const EMPTY_MULTIPART_ROWS: MultipartRow[] = []
const EMPTY_DISABLED_HEADERS: string[] = []
const NO_DEFAULT_HEADERS: ProjectDefaultHeader[] = []
// Stable while a list is not loaded (or no environment is selected): a new `[]` per render would
// rebuild the preview, and give a built-in (`{{$guid}}`, …) a new value, on every render.
const NO_PROJECT_VARS: ProjectVariable[] = []
const NO_ENV_VARS: EnvironmentVariable[] = []
const NO_REPLACED = { headerIds: [] as string[], headerNames: [] as string[], queryNames: [] as string[] }

/** What one way of sending uses: whether the Base URL applies, whether auth is sent at all (`authOff`: the Base URL
 *  toggled off for an endpoint tab, no credential chosen for a History tab), the project default headers added,
 *  the auth, whether it is a History tab's replay (`replay`: a hidden recorded value the chosen auth sends itself
 *  is left out) and whether the current environment is swapped into that recording (`swap`: its address). */
interface SendSettings {
  baseUrlDisabled: boolean
  authOff: boolean
  defaultHeaders: ProjectDefaultHeader[]
  authType: EndpointAuthType | undefined
  authConfig: AuthConfig | null | undefined
  replay: boolean
  /** A History tab's Send carries the project's login (the endpoint's own auth with the active login): it is held
   *  to the final address, see `buildWith`. */
  loginOnly: boolean
  swap: boolean
}

/** The request `execute()` would dispatch, plus why Use current settings left the recorded address alone. */
export type BuiltForSend = BuiltExecutionRequest & {
  addressNote: AddressNote | null
  /** A History replay was to carry the project's login, but the final address (after interpolation and session
   *  overrides) is not one of the project's environments by scheme, host and port: the request was built with no
   *  auth instead. */
  loginHeldBack: boolean
  /** A send to a second environment whose address does not change with the environment: it is refused. */
  addressElsewhere: boolean
}

interface UseExecuteRequestOptions {
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
  endpointName?: string | null
  endpointId?: string | null
  /** The saved endpoint's wait; the tab's own Settings value wins over it. */
  waitSeconds?: number | null
  projectBaseUrl?: string
  /** When true (the URL bar's Base URL toggle switched off), the request is built with
   * no Base URL applied and no auth injected — see `buildExecutionRequest`'s
   * `baseUrlDisabled` for the URL side; auth is suppressed here by overriding every
   * auth input to 'none'/null before it reaches `buildExecutionRequest`, since a
   * different host makes this project's configured/inherited auth meaningless. */
  baseUrlDisabled?: boolean
  queryParams?: Array<{ key: string; value: string; enabled: boolean }> | null
  /** An endpoint's contract samples by query key: an empty `key=` in the address is sent as `key=<sample>`; the draft keeps it empty. */
  querySamples?: ReadonlyMap<string, string>
  /** Project the open tab belongs to. Falls back to the sidebar's globally selected project (e.g. scratchpad tabs with no fixed project). */
  projectId?: string | null
  /** Sends the tab's request to this environment instead of the selected one, which stays selected: its
   * variables, your overrides for it, its login and its Base URL. A token resolves only from its own values,
   * the answer goes to `compareExecutionKey(tabId)`, History records it like any Send, and no extraction rule
   * runs. Endpoint tabs only. */
  targetEnvironmentId?: string
  /** A History tab's Send: the request goes out as the tab holds it, saved to `endpointId`'s History. By
   * default no Base URL is applied and no project default headers are added. `authType`/`authConfig` here are
   * the endpoint's own. Which credential it carries is `auth`: `login` sends the endpoint's own auth with the
   * active login (as the endpoint's tab does: a hidden recorded value it replaces is left out of the request
   * and Login Token Automation runs), `own` the auth set in this tab (the hook's `authType`/`authConfig`
   * options), `none` nothing. */
  recorded?: {
    authType: EndpointAuthType | undefined
    authConfig: AuthConfig | null | undefined
    auth: HistoryAuthMode
    /** The current environment: the tab's Send swaps in the selected environment's address (for a recorded
     *  address whose host is one of `environmentHosts`) and the project's default headers, and the Base URL
     *  stays on. It never changes which credential is sent. */
    current?: { environmentHosts: string[]; hostsSettled: boolean }
    /** The origins (scheme, host, effective port) of the project's environments: the project's login is only ever
     *  sent to an address that is one of them, judged on the final built address. Empty until they have settled. */
    ownedOrigins?: string[]
  }
}

/** The controller of each tab's Send in flight, kept outside the hook: switching tabs remounts the
 * request panel while the Send (and its global loading state) carries on, and the remounted Stop
 * button must still reach it. */
const sendControllers = new Map<string, AbortController>()

/** Stops the Send in flight under an execution key, for a caller that has no hook instance for it. */
export const cancelExecution = (runKey: string) => sendControllers.get(runKey)?.abort()

export function useExecuteRequest(tabId: string, options: UseExecuteRequestOptions = {}) {
  const {
    authType: authTypeOption,
    authConfig: authConfigOption,
    endpointName,
    endpointId,
    projectBaseUrl = '',
    baseUrlDisabled: baseUrlOff = false,
    queryParams,
    querySamples,
    projectId,
    recorded,
    targetEnvironmentId,
  } = options
  const isTargeted = targetEnvironmentId !== undefined
  // The execution state this hook writes; the draft is always the tab's own.
  const runKey = isTargeted ? compareExecutionKey(tabId) : tabId
  // As recorded, the address is used exactly as typed: the Base URL switch is off for good. With the current
  // environment the tab sends like its endpoint: the selected environment's address and the project's default
  // headers, the Base URL on unless switched off. The credential is chosen apart from that (`recorded.auth`).
  const isReplay = !!recorded
  const useCurrent = !!recorded?.current
  const environmentHosts = recorded?.current?.environmentHosts
  const hostsSettled = recorded?.current?.hostsSettled ?? false
  const replayAuth: HistoryAuthMode = recorded?.auth ?? 'none'
  const baseUrlDisabled = baseUrlOff || (isReplay && !useCurrent)
  // A token of the user's own is only ever one of the own-token types: a draft left on Inherit would send the
  // project's login, which is the other choice, so it sends nothing.
  const own = ownTokenAuth(authTypeOption, authConfigOption)
  const authType = !recorded ? authTypeOption : replayAuth === 'login' ? recorded.authType : replayAuth === 'own' ? own.authType : 'none'
  const authConfig = !recorded ? authConfigOption : replayAuth === 'login' ? recorded.authConfig : replayAuth === 'own' ? own.authConfig : null
  // No auth goes out with the Base URL switched off (a different host), nor from a History tab with no credential.
  const authOff = isReplay ? replayAuth === 'none' || (useCurrent && baseUrlOff) : baseUrlDisabled

  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const waitSeconds = effectiveWaitSeconds(draft?.waitSeconds, options.waitSeconds)
  const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const formRows = useUIStore((s) => s.formRows[tabId] ?? EMPTY_FORM_ROWS)
  const urlencodedRows = useUIStore((s) => s.urlencodedRows[tabId] ?? EMPTY_FORM_ROWS)
  const multipartRows = useUIStore((s) => s.multipartRows[tabId] ?? EMPTY_MULTIPART_ROWS)
  const pathParams = useUIStore((s) => s.pathParamDrafts[tabId])
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const chainRules = useUIStore((s) => s.chainRules[tabId] ?? EMPTY_CHAIN_RULES)

  const globalSelectedProjectId = useUIStore((s) => s.selectedProjectId)
  const selectedProjectId = projectId ?? globalSelectedProjectId
  // Resolved against this tab's own project, not the raw global `activeEnvironmentId` —
  // otherwise a tab left open across a project switch could dispatch against another
  // project's environment (F-V3, mirrors the fix already applied in useRunScenarioSuite.ts).
  const { environmentId: activeEnvironmentId, environment: governingEnvironment } = useGoverningEnvironment(selectedProjectId, targetEnvironmentId)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED_HEADERS)

  // Server state — TanStack Query is the source of truth for project and env vars
  const { data: projectVarRows = NO_PROJECT_VARS, isSuccess: projectVarsLoaded } = useProjectVariableList(selectedProjectId)
  const { data: envVarRows = NO_ENV_VARS, isSuccess: envVarsLoaded } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: allProjectDefaultHeaders = NO_DEFAULT_HEADERS, isSuccess: defaultHeadersLoaded } = useProjectDefaultHeaders(selectedProjectId ?? '')
  // As recorded, the project's default headers are not added: the recorded headers already hold what they added.
  const projectDefaultHeaders = useMemo(() => (isReplay && !useCurrent ? NO_DEFAULT_HEADERS : allProjectDefaultHeaders), [isReplay, useCurrent, allProjectDefaultHeaders])
  const { globalScope, overrideScope, overrideRows } = usePersonalVariableScopes(selectedProjectId, targetEnvironmentId)
  const isSecretKey = useSecretKeyTest(selectedProjectId, undefined, targetEnvironmentId)

  // Chain-rule upsert mutations (write back to the API)
  const upsertProjectVariable = useUpsertProjectVariable(selectedProjectId)
  const upsertEnvVariable = useUpsertEnvironmentVariable(activeEnvironmentId, selectedProjectId)
  const upsertGlobalVariable = useUpsertGlobalVariable()

  const queryClient = useQueryClient()
  // `inherit` resolves to the viewer's active login in the endpoint's area (ADR 039 §1); with no
  // endpoint (a scratchpad), the default area's.
  const inherited = useInheritedAuth(selectedProjectId, endpointId)
  const projectDefaultAuthType = inherited.authType
  const projectDefaultAuthConfig = inherited.authConfig
  // Which names a send to a second environment may only resolve from that environment's own values.
  const { data: authAreas } = useAuthAreas(selectedProjectId ?? '')
  const isTokenKey = useMemo(() => {
    if (!isTargeted) return undefined
    const logins = (authAreas ?? []).flatMap((area) => area.logins)
    return buildTokenKeyTest({
      authConfigs: [authConfig, projectDefaultAuthConfig, ...logins.map((login) => login.auth_config as AuthConfig | null)],
      loginTokenKeys: logins.map((login) => login.token_variable_key),
      headers: [...(draft?.headers ?? []), ...projectDefaultHeaders],
      url: draft?.url ?? '',
      queryParams: queryParams ?? [],
    })
  }, [isTargeted, authAreas, authConfig, projectDefaultAuthConfig, draft, projectDefaultHeaders, queryParams])
  // That login's Login Token Automation, reused here (not just its own manual "Refresh" button in
  // Project Settings) to auto-refresh a token that's empty before the first send, and
  // to retry exactly once after a 401 — client-side only, matching Phase 6 Guardrail 2
  // ("client stays the only dispatcher"). It needs an active environment, whose own override
  // the token goes to (ADR 039 §4). Scoped to this single-request Send path; a Workflow run
  // logs in once in its pre-flight instead.
  // Never for the login's own login endpoint, so a failing login can still be debugged by sending it.
  const automationLogin =
    !authOff && (!isReplay || replayAuth === 'login') && activeEnvironmentId && loginLogsIn(inherited.login) && endpointId !== inherited.login.login_endpoint_id ? inherited.login : null
  const { refresh: refreshAuthToken, refreshWithResult: logInWithAutomation } = useRefreshAuthToken({
    projectId: selectedProjectId,
    environmentId: activeEnvironmentId,
    projectBaseUrl,
    authConfig: automationLogin,
    isTokenKey,
  })

  // OAuth2 (ADR 026 §3): get a token before Send when none is stored — Client Credentials
  // fetches it, Authorization Code has the user sign in first. Only Client Credentials
  // refetches on a 401; an Authorization Code 401 is shown with **Get new token**.
  // Suppressed with the Base URL toggle, like every other auth.
  const { fetchToken: fetchOAuth2Token, isPending: isFetchingOAuth2Token } = useOAuth2Token({
    projectId: selectedProjectId,
    endpointId: endpointId ?? null,
    targetEnvironmentId,
    isTokenKey,
  })
  const oauth2Config = useMemo(() => {
    if (authOff) return null
    const effective = resolveEffectiveAuthConfig(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
    return isClientCredentials(effective) || isAuthorizationCode(effective) ? effective : null
  }, [authOff, authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig])

  const setLoading = useExecutionStore((s) => s.setLoading)
  const setSuccess = useExecutionStore((s) => s.setSuccess)
  const setError = useExecutionStore((s) => s.setError)
  const setStopped = useExecutionStore((s) => s.setStopped)
  const setAppliedRules = useExecutionStore((s) => s.setAppliedRules)
  const setLastExecutedRequest = useExecutionStore((s) => s.setLastExecutedRequest)
  const setHistorySave = useExecutionStore((s) => s.setHistorySave)
  const tabExecution = useExecutionStore((s) => s.tabs[runKey])

  const addEntry = useJournalStore((s) => s.addEntry)
  const createHistoryEntry = useCreateRequestHistoryEntry(endpointId ?? null)

  // The credential names this endpoint's auth injects — masked wherever a request is
  // shared with other project members: History here, and Save as Example (via the return
  // value). Deliberately not suppressed by the Base URL toggle the way injection is:
  // masking a name that wasn't sent is harmless, and the toggle may have changed since
  // the request being saved was sent.
  // A History tab also masks every header and parameter its recording held as `[redacted]`: those names
  // were credentials when it was saved (a teammate's login is not this viewer's), and the user may type the
  // real value back in, which must not be stored readable (SEC-03).
  const recordedMasked = useExecutionStore((s) => (recorded ? s.recordedEntries[tabId] : undefined))
  const credentialKeys = useMemo(() => {
    if (!recorded) return authInjectionKeys(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
    // The endpoint's credential names and the tab's own auth's are both masked, whichever the Send carries.
    const endpointKeys = authInjectionKeys(recorded.authType, recorded.authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
    const ownKeys = authInjectionKeys(authTypeOption, authConfigOption, projectDefaultAuthType, projectDefaultAuthConfig)
    const keys = { headers: [...new Set([...endpointKeys.headers, ...ownKeys.headers])], query: [...new Set([...endpointKeys.query, ...ownKeys.query])] }
    if (!recordedMasked) return keys
    const query = recordedMasked.request.url.split('?').slice(1).join('?').split('#')[0]
    return {
      headers: [...new Set([...keys.headers, ...Object.entries(recordedMasked.request.headers).filter(([, v]) => holdsMaskedValue(v)).map(([k]) => k)])],
      query: [...new Set([...keys.query, ...rawQueryPairs(query).filter((p) => holdsMaskedValue(p.value)).map((p) => p.key)])],
    }
  }, [recorded, recordedMasked, authType, authConfig, authTypeOption, authConfigOption, projectDefaultAuthType, projectDefaultAuthConfig])

  const isLoading = tabExecution?.status === 'loading' || isFetchingOAuth2Token
  const status = tabExecution?.status ?? 'idle'

  // Aborts the Send in flight (the Stop button), including an OAuth2 token fetch it's waiting on.
  const cancel = useCallback(() => sendControllers.get(runKey)?.abort(), [runKey])

  // How this tab sends (the Base URL and auth, the default headers, whether the current environment is swapped in
  // for a History tab's recording), and how the same tab would send as recorded, to compare the two.
  const chosenSettings = useMemo<SendSettings>(
    () => ({ baseUrlDisabled, authOff, defaultHeaders: projectDefaultHeaders, authType, authConfig, replay: isReplay, loginOnly: isReplay && replayAuth === 'login', swap: useCurrent }),
    [baseUrlDisabled, authOff, projectDefaultHeaders, authType, authConfig, isReplay, replayAuth, useCurrent],
  )
  const recordedSettings = useMemo<SendSettings | null>(
    () => (recorded ? { baseUrlDisabled: true, authOff: true, defaultHeaders: NO_DEFAULT_HEADERS, authType: undefined, authConfig: null, replay: false, loginOnly: false, swap: false } : null),
    [recorded],
  )

  // The hidden recorded rows the current settings replace: a `[redacted]` header named like one the login's
  // auth or a project default header sends (not switched off for this tab), and a `[redacted]` query parameter
  // named like the login's API key. They are not sent, and do not stop Send; anything else hidden still does.
  const replacedBy = useCallback((settings: SendSettings) => {
    if (!settings.replay || !draft) return NO_REPLACED
    const keys = settings.authOff ? { headers: [], query: [] } : authInjectionKeys(settings.authType, settings.authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
    const rows = replacedHiddenHeaders(draft.headers, [
      ...keys.headers,
      ...settings.defaultHeaders.filter((h) => !disabledProjectHeaders.includes(h.id)).map((h) => h.key),
    ])
    return {
      headerIds: rows.map((h) => h.id),
      headerNames: rows.map((h) => h.key.trim()),
      queryNames: withoutReplacedQuery(draft.url, keys.query).removed,
    }
  }, [draft, disabledProjectHeaders, projectDefaultAuthType, projectDefaultAuthConfig])
  const replacedByCurrentSettings = useMemo(() => replacedBy(chosenSettings), [replacedBy, chosenSettings])
  // The rows the chosen settings send: every one but the replaced.
  const chosenHeaders = useMemo<RequestHeader[]>(
    () => (draft?.headers ?? []).filter((h) => !replacedByCurrentSettings.headerIds.includes(h.id)),
    [draft, replacedByCurrentSettings],
  )

  // Scope resolution order: Session → Your overrides → Active Environment → Project → Global.
  // `fresh` lets execute()'s auto-refresh-and-retry rebuild the request with a
  // just-refreshed token read straight from the query cache (it lands in the env
  // variable, or in the user's own override when that key is overridden), without
  // waiting for this hook's own rows to reflect it on next render.
  const resolutionScopes = useCallback((fresh?: FreshVariableRows) => {
    const envScope = buildEnvironmentScope(fresh?.envVarRows ?? envVarRows, projectVarRows)
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const rows = fresh?.overrideRows ?? overrideRows
    const chain = isTokenKey && activeEnvironmentId
      ? targetEnvironmentScopes({ session: sessionOverrides, overrideRows: rows, environmentId: activeEnvironmentId, environment: envScope, project: projectScope, global: globalScope }, isTokenKey)
      : [sessionOverrides, fresh?.overrideRows ? buildOverrideMap(rows, activeEnvironmentId) : overrideScope, envScope, projectScope, globalScope]
    return { scopes: [...(fresh?.probe ? [fresh.probe] : []), ...chain], envScope, overrideRows: rows }
  }, [envVarRows, projectVarRows, overrideRows, isTokenKey, activeEnvironmentId, sessionOverrides, globalScope, overrideScope])

  // Builds the exact `ExecutionRequest` `execute()` would dispatch, without dispatching
  // it — extracted so "Copy/Preview/Edit as cURL" (`RequestPanel.tsx`'s pre-Send fallback)
  // can reuse the real scope-resolution/auth/header/base-URL logic instead of a separate,
  // divergent reimplementation (audit F-B4: the old inline fallback did naive string
  // concatenation for the base URL, never interpolated `{{baseUrl}}`, and carried no
  // project defaults or auth). Returns `null` before the draft initializes.
  const buildOnce = useCallback((settings: SendSettings, fresh?: FreshVariableRows): Omit<BuiltForSend, 'loginHeldBack'> | null => {
    if (!draft) return null

    const { scopes, envScope, overrideRows: scopedOverrides } = resolutionScopes(fresh)

    // Determine effective body string: form/urlencoded rows take precedence over raw draft body
    const rawBody: string | null = (() => {
      if (!BODY_METHODS.has(draft.method)) return null
      if (bodyMode === 'form') {
        const object = formRowsToObject(formRows)
        if (Object.keys(object).length === 0) return null
        return JSON.stringify(object)
      }
      if (bodyMode === 'urlencoded' || bodyMode === 'multipart' || bodyMode === 'binary') return null
      return draft.body.trim() ? draft.body : null
    })()
    // Form-data rows go to the builder as they are: it interpolates the Text ones into `multipart` parts.
    const multipartBodyRows = BODY_METHODS.has(draft.method) && bodyMode === 'multipart' ? multipartRows : null
    const binaryBodyRow = BODY_METHODS.has(draft.method) && bodyMode === 'binary' ? binaryRowOf(multipartRows) ?? newBinaryRow() : null
    // Urlencoded rows go to the builder unencoded: it interpolates each one before encoding it.
    const urlencodedBodyRows = BODY_METHODS.has(draft.method) && bodyMode === 'urlencoded'
      ? urlencodedRows.filter((r) => r.enabled && r.key.trim()).map((r) => ({ key: r.key, value: r.value }))
      : null
    // Matches the Content-Type `setBodyMode` already corrects any leftover explicit
    // header to when the user picks this encoder (`lib/store.ts`) — this is the
    // invisible default applied when no explicit header is present at all.
    const defaultContentType = bodyMode === 'urlencoded' ? 'application/x-www-form-urlencoded' : 'application/json'

    const replaced = replacedBy(settings)
    const explicitHeaders = draft.headers
      .filter((h) => h.enabled && h.key.trim() && !replaced.headerIds.includes(h.id))
      .map((h) => ({ key: h.key.trim(), value: h.value }))

    // Append enabled query params from the endpoint definition
    const enabledParams = (queryParams ?? []).filter((p) => p.enabled && p.key.trim())
    const extraQueryParams = Object.fromEntries(
      enabledParams.map((p) => [p.key, interpolate(p.value, scopes)]),
    )

    // Shared by every request builder (Send, Workflow real run, Workflow dry run) so
    // auth-vs-header precedence, Content-Type precedence, header de-duplication, and
    // unresolved-`{{variable}}` collection can never diverge between them again
    // (2026-08-17 audit §2.0/§9 Q1).
    // A History tab's hidden API key parameter that the chosen auth sends itself is left out. With the current
    // environment, a recorded address on one of the project's environments hands its path to the builder, which
    // applies the selected environment's Base URL to it as for an endpoint Send. Anything else is the address
    // as the tab holds it.
    let url = draft.url
    let addressNote: AddressNote | null = null
    if (settings.replay) {
      const authQuery = settings.authOff ? [] : authInjectionKeys(settings.authType, settings.authConfig, projectDefaultAuthType, projectDefaultAuthConfig).query
      url = withoutReplacedQuery(url, authQuery).url
    }
    url = fillQuerySamples(url, querySamples)
    if (settings.swap && !settings.baseUrlDisabled) {
      const baseTemplate = effectiveBaseUrlTemplate(projectBaseUrl, scopes)
      const base = baseTemplate ? interpolate(baseTemplate, scopes).trim() : ''
      const swapped = swapAddress(url, {
        environmentHosts: environmentHosts ?? [],
        hostsSettled,
        baseResolves: /^https?:\/\/[^/\s]/i.test(base) && !base.includes('{{'),
      })
      url = swapped.url
      addressNote = swapped.note
    }
    const built = buildExecutionRequest({
      method: draft.method,
      url,
      pathParams,
      rawBody,
      urlencodedRows: urlencodedBodyRows,
      multipartRows: multipartBodyRows,
      binaryRow: binaryBodyRow,
      explicitHeaders,
      scopes,
      // A different (or absent) Base URL makes this project's configured/inherited auth
      // meaningless — suppressed at the input rather than in `buildExecutionRequest`
      // itself, so every other caller (Workflow runs, dry runs) is unaffected.
      authType: settings.authOff ? 'none' : settings.authType,
      authConfig: settings.authOff ? null : settings.authConfig,
      projectDefaultAuthType: settings.authOff ? 'none' : projectDefaultAuthType,
      projectDefaultAuthConfig: settings.authOff ? null : projectDefaultAuthConfig,
      projectDefaultHeaders: settings.defaultHeaders,
      disabledProjectHeaderIds: disabledProjectHeaders,
      baseUrl: projectBaseUrl,
      baseUrlDisabled: settings.baseUrlDisabled,
      extraQueryParams,
      isSecretKey,
      defaultContentType,
    })
    // The params are interpolated above, before the builder sees them, so their empty
    // variables are found here.
    const paramEmptyKeys = emptyVariableKeys(enabledParams.map((p) => p.value), scopes)
    // The same goes for the Secret variables in the Params rows: the builder only sees their filled-in values,
    // so the called-URL line's masking collects them here from the raw keys and values (SEC-03).
    // Their variable values are kept by name too, so one switched to Secret after this Send is masked then.
    const paramTemplates = enabledParams.flatMap((p) => [p.key, p.value])
    const lookupParamVariable = (key: string) => resolveFromScopes(key, scopes) || null
    const addressElsewhere = isTargeted && !!activeEnvironmentId && !addressFollowsEnvironment(
      url,
      built.request.url,
      settings.baseUrlDisabled ? '' : resolveEffectiveBaseUrl(projectBaseUrl, scopes),
      { environment: envScope, overrideRows: scopedOverrides, environmentId: activeEnvironmentId },
    )
    const withParamSecrets = {
      ...built,
      addressNote,
      addressElsewhere,
      urlSecretValues: [...built.urlSecretValues, ...secretVariableValues(paramTemplates, lookupParamVariable, isSecretKey)],
      urlVariableValues: { ...built.urlVariableValues, ...referencedVariableValues(paramTemplates, lookupParamVariable) },
    }
    if (paramEmptyKeys.length === 0) return withParamSecrets
    return { ...withParamSecrets, emptyKeys: [...new Set([...built.emptyKeys, ...paramEmptyKeys])] }
  }, [
    replacedBy,
    environmentHosts,
    hostsSettled,
    draft,
    bodyMode,
    formRows,
    urlencodedRows,
    multipartRows,
    resolutionScopes,
    isTargeted,
    activeEnvironmentId,
    disabledProjectHeaders,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    projectBaseUrl,
    queryParams,
    querySamples,
    pathParams,
    isSecretKey,
  ])
  // The project's login only ever goes to one of the project's environments, judged on the address the request
  // really goes to: the final built one, after interpolation (`h{{rest}}`), the Base URL and session overrides, by
  // scheme, host and effective port. Anything else is built again with no auth, which the callers see as
  // `loginHeldBack`. A token of the user's own is theirs to send anywhere, so only the login is held to this.
  const ownedOriginList = recorded?.ownedOrigins
  const buildWith = useCallback((settings: SendSettings, fresh?: FreshVariableRows): BuiltForSend | null => {
    const first = buildOnce(settings, fresh)
    if (!first) return null
    if (!settings.loginOnly || settings.authOff) return { ...first, loginHeldBack: false }
    const origin = originKeyOf(first.request.url)
    if (origin !== null && (ownedOriginList ?? []).includes(origin)) return { ...first, loginHeldBack: false }
    const held = buildOnce({ ...settings, authOff: true, authType: 'none', authConfig: null, loginOnly: false }, fresh)
    return held ? { ...held, loginHeldBack: true } : null
  }, [buildOnce, ownedOriginList])
  const buildRequest = useCallback((fresh?: FreshVariableRows) => buildWith(chosenSettings, fresh), [buildWith, chosenSettings])
  // The same tab as `buildRequest` would send it as recorded (a History tab only): What changed compares the two.
  const previewAsRecorded = useCallback(() => (recordedSettings ? buildWith(recordedSettings) : null), [buildWith, recordedSettings])

  // Every `{{key}}`/`{pathParam}` still unresolved after interpolation across the whole
  // request (URL, body, headers) — the same `unresolvedKeys` the Workflow pre-flight check
  // blocks a run on (`useRunScenarioSuite.ts`), now surfaced for Send too instead of only
  // the narrower malformed-URL case `describeUnresolvedUrl` already caught (2026-08-20 UX
  // audit §19-4: "apply the same pre-flight to single-request Send").
  const preflight = useMemo(() => buildRequest(), [buildRequest])
  // The login's token variable doesn't block Send: Send logs in for it first (below), so a login
  // whose token variable doesn't exist yet still sends on its first try.
  const automationTokenKey = automationLogin ? unwrapVariableKey(automationLogin.token_variable_key) : null
  const unresolvedVariables = useMemo(
    () => (preflight?.unresolvedKeys ?? []).filter((key) => key !== automationTokenKey),
    [preflight, automationTokenKey],
  )
  // Defined but empty: Send still goes out (Postman sends empty values too), and the Run view
  // says which ones were empty (UX-variable-empty-resolves-green).
  const emptyVariables = useMemo(() => preflight?.emptyKeys ?? [], [preflight])
  // The empty ones the last dispatched request used, set only once a request actually goes
  // out (not on a cancelled production confirm or a missing-host refusal); a name drops out
  // once it has a value.
  const [dispatchedEmptyKeys, setDispatchedEmptyKeys] = useState<string[]>([])
  const sentEmptyVariables = useMemo(
    () => dispatchedEmptyKeys.filter((key) => emptyVariables.includes(key)),
    [dispatchedEmptyKeys, emptyVariables],
  )

  // Reads the env-variable and override rows straight from the query cache — a token
  // refresh patches whichever one it wrote synchronously, before this hook re-renders.
  const readFreshVariableRows = useCallback((): FreshVariableRows => ({
    envVarRows: activeEnvironmentId
      ? queryClient.getQueryData<EnvironmentVariable[]>(environmentVariableQueryKey(activeEnvironmentId))
      : undefined,
    overrideRows: selectedProjectId
      ? queryClient.getQueryData<VariableOverride[]>(variableOverrideQueryKey(selectedProjectId))
      : undefined,
  }), [activeEnvironmentId, selectedProjectId, queryClient])

  // Whether all a send to a second environment resolves from has arrived (a missing list would fall back to
  // shared values, another environment's).
  const isTargetLoaded = useCallback(() => {
    if (!governingEnvironment || !envVarsLoaded || !projectVarsLoaded || !defaultHeadersLoaded || !selectedProjectId) return false
    return [variableOverrideQueryKey(selectedProjectId), globalVariableQueryKey, authAreasQueryKey(selectedProjectId), folderListQueryKey(selectedProjectId), endpointListQueryKey(selectedProjectId)]
      .every((key) => queryClient.getQueryData(key) !== undefined)
  }, [governingEnvironment, envVarsLoaded, projectVarsLoaded, defaultHeadersLoaded, selectedProjectId, queryClient])

  const execute = useCallback(async () => {
    if (isLoading) return
    const controller = new AbortController()
    sendControllers.set(runKey, controller)
    // What the tab showed before this Send — a Stop puts it back instead of reporting a failure.
    const previous = useExecutionStore.getState().tabs[runKey]
    setDispatchedEmptyKeys([])
    let built = buildRequest()
    if (!built) return

    // Nothing is sent to a second environment before all it resolves from has arrived, nor to an address that
    // ignores the environment. Both stop ahead of the login and OAuth2 requests, which POST too.
    const environmentName = governingEnvironment?.name ?? ''
    const elsewhere = `Not sent to ${environmentName}: this address stays the same whichever environment is asked.`
    if (isTargeted) {
      if (!isTargetLoaded()) {
        setError(runKey, 'Not sent: the other environment is not loaded yet. Try again.')
        return
      }
      if (built.addressElsewhere) {
        setError(runKey, elsewhere)
        return
      }
    }

    // An explicit Authorization header wins over the configured auth (buildExecutionRequest),
    // so there's no token to fetch for it.
    const usesOAuth2 = !!oauth2Config && !built.loginHeldBack && !chosenHeaders.some(
      (h) => h.enabled && normalizeHeaderKey(h.key) === 'authorization',
    )
    if (usesOAuth2 && oauth2Config) {
      const currentScopes = resolutionScopes().scopes
      if (!resolveFromScopes(oauth2TokenVariable(oauth2Config), currentScopes).trim()) {
        // No sign-in window opens for an environment the user is not on.
        if (isTargeted && isAuthorizationCode(oauth2Config)) {
          setError(runKey, `Not sent to ${environmentName}: you have no token there. Select it and choose Get new token.`)
          return
        }
        const fetched = await fetchOAuth2Token(oauth2Config, controller.signal)
        if (controller.signal.aborted) {
          setStopped(runKey, previous)
          return
        }
        if (!fetched.ok) {
          setError(runKey, `OAuth2 token: ${fetched.error}`)
          return
        }
        const rebuilt = buildRequest(readFreshVariableRows())
        if (rebuilt) built = rebuilt
      }
    }

    // Auto-refresh before the first send when Login Token Automation is configured
    // and its managed token variable is currently empty — missing from every scope
    // entirely (never fetched yet) or present with an empty value (cleared/expired) —
    // same effect as clicking "Refresh" in Project Settings' Auth tab, just automatic.
    // Runs *before* the unresolved-keys block below: a variable that doesn't exist at
    // all yet is exactly the "unresolved" case that block would otherwise reject the
    // send for, so refreshing first is what lets a first-ever send succeed unattended.
    // Only a request that sends the login's token logs it in (through its auth, a header, the URL or
    // the body). A login that fails sends nothing and says why, as a Workflow run does.
    const loginForSend = automationLogin && automationTokenKey
      ? (() => {
          const probed = buildRequest({ probe: { [automationTokenKey]: LOGIN_TOKEN_PROBE } })?.request
          const sent = probed ? [probed.url, probed.body ?? '', ...Object.values(probed.headers)] : []
          return sent.some((part) => part.includes(LOGIN_TOKEN_PROBE)) ? automationLogin : null
        })()
      : null
    if (loginForSend) {
      const tokenKey = unwrapVariableKey(loginForSend.token_variable_key)
      const currentScopes = resolutionScopes().scopes
      if (!resolveFromScopes(tokenKey, currentScopes).trim()) {
        const refreshed = await logInWithAutomation()
        if (refreshed.ok) {
          const rebuilt = buildRequest(readFreshVariableRows())
          if (rebuilt) built = rebuilt
        } else {
          // The login is named once the project has more than one, as a Workflow run names it.
          const automation = inherited.label ? `Login Token Automation of "${loginForSend.name}"` : 'Login Token Automation'
          setError(runKey, `${automation} couldn't get a token for {{${tokenKey}}}: ${refreshed.error}`)
          return
        }
      }
    }

    // A History tab's body fields the recording held as `[redacted]` are masked again in the History row, and
    // the values typed over them are masked wherever the shared copies hold them, Save as Example's too (SEC-03).
    // A Form-data send keeps its parts in `multipart`, not `body`, so both sides are compared as the parts' JSON list.
    const recordedText = recordedMasked?.request.multipart
      ? recordedMultipartBody(recordedMasked.request.multipart)
      : recordedMasked?.request.body ?? null
    const retypedBody = (sent: ExecutionRequest) => maskRetypedBodyFields(recordedText, sent.multipart ? recordedMultipartBody(sent.multipart) : sent.body)
    let request = built.request
    let retyped = retypedBody(request)
    let bodySecrets = [...built.bodySecretValues, ...retyped.replaced]
    let urlSecrets = [...built.urlSecretValues]
    let urlVariables = built.urlVariableValues
    const { unresolvedKeys } = built

    // Block entirely — zero dispatch — when any `{{variable}}`/`{pathParam}` is still
    // unresolved, mirroring the Workflow runner's pre-flight block (`useRunScenarioSuite.ts`)
    // instead of firing a request that would just 401/404 on the literal template text.
    // `RequestPanel.tsx` renders the "Run blocked" banner off this same `unresolvedVariables`
    // value, so the two can never disagree about why nothing was sent.
    if (unresolvedKeys.length > 0) {
      // No banner watches a second environment's variables, so its answer says why.
      if (isTargeted) {
        const names = unresolvedKeys.map((key) => (/^[:{]/.test(key) ? key : `{{${key}}}`)).join(', ')
        setError(runKey, `Not sent to ${environmentName}: ${names} has no value there.`)
      }
      return
    }
    // Again on the request about to go out: a login or token fetch has rebuilt it since.
    if (built.addressElsewhere) {
      setError(runKey, elsewhere)
      return
    }

    // Still block on a malformed final URL — `buildExecutionRequest` never runs
    // `collectUnresolvedKeys` against `effectiveBase` itself (only the raw path before it's
    // combined with the base URL), so an unresolved `{{var}}` living in the *base URL* (e.g.
    // an undefined `{{baseUrl}}`-referencing project setting) reaches `request.url` without
    // ever entering `unresolvedKeys` above — this is the one case that check doesn't cover
    // (2026-08-17 audit §2.5, findings 1-2).
    // The same pre-flight stops a URL that is still only a path (no Base URL applied, no host
    // typed): it would otherwise fail as "Could not resolve host: <first path segment>".
    const unresolvedMessage = describeUnresolvedUrl(request.url) ?? describeMissingHost(request.url)
    if (unresolvedMessage) {
      setError(runKey, unresolvedMessage)
      return
    }

    // A file is picked per send and never kept: a File row or a Binary body with none (a reloaded tab, a
    // teammate's copy) stops here with what to choose, instead of sending the request without its file.
    const missingFile = missingFileMessage(request)
    if (missingFile) {
      setError(runKey, missingFile)
      return
    }

    useUIStore.getState().pinTab(tabId)
    setLoading(runKey)
    setDispatchedEmptyKeys(built.emptyKeys)

    const sentContext = (sent: typeof built) => ({
      environmentName: governingEnvironment?.name ?? null,
      headerSecrets: sent.headerSecretValues,
      variables: sent.headerBodyVariableValues,
    })
    setLastExecutedRequest(runKey, request, credentialKeys, bodySecrets, urlSecrets, urlVariables, sentContext(built))
    let result = await dispatch(request, { signal: controller.signal, waitSeconds, credentialHeaders: credentialKeys.headers })

    // A 401 might just mean the token expired since it was last fetched — refresh
    // once and retry the exact same request once before surfacing it, instead of
    // interrupting the user for what's often just a short-lived-token hiccup. If the
    // retry also fails (or the refresh itself fails), the 401 is shown as normal —
    // exactly one retry, never a loop.
    if (result.response.status === 401 && usesOAuth2 && isClientCredentials(oauth2Config)) {
      const fetched = await fetchOAuth2Token(oauth2Config, controller.signal)
      if (fetched.ok) {
        const retryBuilt = buildRequest(readFreshVariableRows())
        if (retryBuilt && retryBuilt.unresolvedKeys.length === 0) {
          request = retryBuilt.request
          retyped = retypedBody(request)
          bodySecrets = [...retryBuilt.bodySecretValues, ...retyped.replaced]
          urlSecrets = [...retryBuilt.urlSecretValues]
          urlVariables = retryBuilt.urlVariableValues
          setLastExecutedRequest(runKey, request, credentialKeys, bodySecrets, urlSecrets, urlVariables, sentContext(retryBuilt))
          result = await dispatch(request, { signal: controller.signal, waitSeconds, credentialHeaders: credentialKeys.headers })
        }
      }
    } else if (result.response.status === 401 && loginForSend) {
      const refreshed = await refreshAuthToken()
      if (refreshed) {
        const retryBuilt = buildRequest(readFreshVariableRows())
        if (retryBuilt && retryBuilt.unresolvedKeys.length === 0) {
          request = retryBuilt.request
          retyped = retypedBody(request)
          bodySecrets = [...retryBuilt.bodySecretValues, ...retyped.replaced]
          urlSecrets = [...retryBuilt.urlSecretValues]
          urlVariables = retryBuilt.urlVariableValues
          setLastExecutedRequest(runKey, request, credentialKeys, bodySecrets, urlSecrets, urlVariables, sentContext(retryBuilt))
          result = await dispatch(request, { signal: controller.signal, waitSeconds, credentialHeaders: credentialKeys.headers })
        }
      }
    }

    // A request the user stopped is not a result: nothing goes to History or the chain rules,
    // and the tab goes back to what it showed before (also when Stop lands during a 401 retry).
    if (controller.signal.aborted) {
      setStopped(runKey, previous)
      return
    }

    if (result.response.status === 0) {
      setError(runKey, result.response.statusText, true)
    } else {
      setSuccess(runKey, result.response, governingEnvironment ? { id: governingEnvironment.id, name: governingEnvironment.name } : null)
    }

    // Endpoint-scoped runs persist history server-side (Phase 6.2 P1-9) so it's
    // visible to teammates and capped per-endpoint instead of a client-only global
    // cap; scratchpad runs (no endpoint) have nowhere to scope persistence to and
    // keep using the client-only journal.
    // The login this request sent, by name (ADR 039 §8): only when `inherit` resolved to one and the
    // project has more than one, since a lone login is not a choice worth recording. An explicit
    // Authorization header or the Base URL toggle sends none.
    const sentLoginName =
      authType === 'inherit' && !authOff && !built.loginHeldBack && inherited.label && inherited.login && inherited.login.auth_type !== 'none' &&
      !chosenHeaders.some((h) => h.enabled && normalizeHeaderKey(h.key) === 'authorization')
        ? inherited.login.name
        : null
    if (endpointId) {
      // Shared, per-endpoint history is readable by any project member — mask the resolved
      // Authorization value (F-A10) and any API-key credential (header or query param)
      // before it's persisted, and the response's credentials too (HIST-MASK): a refreshed
      // token or session cookie in its headers, token fields in its body and any sent
      // credential it echoes; and the request body's credential fields and credential-named
      // variables (HIST-MASK-REQ), so a login's password isn't stored either. The dispatched
      // `request` above (and the client-only journal entry below) keep the real values.
      const redacted = redactSharedRequest(request, credentialKeys)
      const sentValues = sentCredentialValues(request, credentialKeys)
      // The URL's Secret variable values are masked too, plain or URL-encoded, and what a History
      // tab's Send typed over a path segment its recording held as `[redacted]` (HIST-MASK-URL-SECRETS).
      const shared = {
        ...redacted,
        url: redactSharedUrl(maskRetypedUrlSegments(recordedMasked?.request.url ?? null, redacted.url), [...urlSecrets, ...sentValues]),
      }
      const noResponse = result.response.status === 0
      const settings = useCurrent ? 'current' : 'recorded'
      // The credential this Send really carried (Log in again is offered for the login only).
      const auth: HistoryAuthMode = authOff || built.loginHeldBack ? 'none' : replayAuth
      setHistorySave(runKey, { request, saved: 'pending', noResponse, settings, auth })
      // A save that finishes after its tab closed records nothing: `clearTab` already dropped the tab's entry.
      const saveSettled = (saved: 'saved' | 'failed') => {
        if (useUIStore.getState().openTabs.some((t) => t.id === tabId)) setHistorySave(runKey,{ request, saved, noResponse, settings, auth })
      }
      createHistoryEntry.mutateAsync({
        method: request.method,
        url: shared.url,
        request_headers: shared.headers,
        // A History tab's body field the recording held as `[redacted]` is masked again, whatever its name.
        // A Form-data send has no text body: its parts are recorded as a list (files by name and size).
        request_body: redactSharedRequestBody(request.binary ? recordedBinaryBody(request.binary) : retyped.body, [...bodySecrets, ...sentValues]),
        response_status_code: result.response.status,
        response_headers: redactSharedResponseHeaders(result.response.headers, credentialKeys.headers),
        response_body: redactSharedResponseBody(maskEchoedValues(result.response.body, retyped.replaced), [...sentValues, ...bodySecrets]),
        duration_ms: result.response.durationMs,
        ...(sentLoginName ? { auth_login_name: sentLoginName } : {}),
      }).then(
        (entry) => {
          saveSettled('saved')
          // "My recent sends": a light client-side record (never headers, bodies or credentials) keyed by
          // the saved entry's id, so Load into Run can find the full, masked entry again.
          if (entry && selectedProjectId) {
            useUIStore.getState().recordRecentSend({
              id: entry.id,
              endpointId,
              projectId: selectedProjectId,
              method: request.method as HttpMethod,
              name: endpointName ?? shared.url,
              url: shared.url,
              status: result.response.status,
              sentAt: entry.timestamp,
              environmentName: governingEnvironment?.name ?? null,
            })
          }
        },
        () => saveSettled('failed'),
      )
    } else {
      // The quick request's log is kept in this browser until cleared: its Auth token (the Authorization
      // header, an API key's header or query param) and other credential headers are masked, and so is
      // any echo of them in the response body; the response headers go through the shared-response rule
      // (`Set-Cookie`, `X-Auth-Token`, …) (UX-scratchpad-auth-mask). The dispatched `request` and the
      // response on screen keep the real values.
      const logged = redactSharedRequest(request, credentialKeys)
      addEntry({
        id: crypto.randomUUID(),
        endpointName: endpointName ?? null,
        endpointId: null,
        method: request.method,
        url: logged.url,
        status: result.response.status,
        durationMs: result.response.durationMs,
        timestamp: new Date().toISOString(),
        ...(sentLoginName ? { loginName: sentLoginName } : {}),
        request: logged,
        // The bytes stay on the response on screen only (for Save); the journal keeps the short text note.
        response: { ...result.response, bodyBase64: undefined, headers: redactSharedResponseHeaders(result.response.headers, credentialKeys.headers), body: maskSentCredentialEchoes(result.response.body, sentCredentialValues(request, credentialKeys)) },
      })
    }

    // Apply post-request chain rules: extract JSON path values into variables
    if (!isTargeted && chainRules.length > 0 && result.response.body) {
      let parsed: unknown = null
      try {
        parsed = parseJsonExact(result.response.body)
      } catch {
        // Response is not JSON — skip all extraction rules
      }

      if (parsed !== null) {
        // Only a rule whose value was actually written counts as applied (the Extractions tab says
        // "Saved" for it): one skipped for want of an environment/project, or whose save failed, does not.
        const dispatched: { rule: ChainRule; saved: Promise<unknown> }[] = []
        for (const rule of chainRules) {
          if (!rule.jsonPath.trim() || !rule.variableKey.trim()) continue
          const extracted = resolveJsonPath(parsed, rule.jsonPath)
          if (extracted === null) continue

          const key = rule.variableKey.trim()
          if (rule.scope === 'global') {
            dispatched.push({ rule, saved: upsertGlobalVariable.mutateAsync({ key, value: extracted }) })
          } else if (rule.scope === 'project') {
            if (selectedProjectId) {
              dispatched.push({ rule, saved: upsertProjectVariable.mutateAsync({ key, value: extracted }) })
            } else {
              console.warn('[chain] Extraction scope "project" skipped — no project selected')
            }
          } else if (rule.scope === 'env') {
            if (activeEnvironmentId) {
              dispatched.push({ rule, saved: upsertEnvVariable.mutateAsync({ key, value: extracted }) })
            } else {
              console.warn('[chain] Extraction scope "env" skipped — no active environment')
            }
          }
        }
        const outcomes = await Promise.allSettled(dispatched.map((d) => d.saved))
        setAppliedRules(
          runKey,
          dispatched.filter((_, i) => outcomes[i].status === 'fulfilled').map((d) => d.rule),
        )
      }
    }
  }, [
    buildRequest,
    isLoading,
    tabId,
    runKey,
    isTargeted,
    resolutionScopes,
    isTargetLoaded,
    selectedProjectId,
    activeEnvironmentId,
    governingEnvironment,
    endpointName,
    endpointId,
    waitSeconds,
    chainRules,
    setLoading,
    setSuccess,
    setAppliedRules,
    setError,
    setStopped,
    setLastExecutedRequest,
    setHistorySave,
    addEntry,
    createHistoryEntry,
    credentialKeys,
    recordedMasked,
    authType,
    authOff,
    useCurrent,
    chosenHeaders,
    inherited,
    upsertGlobalVariable,
    upsertProjectVariable,
    upsertEnvVariable,
    automationLogin,
    automationTokenKey,
    logInWithAutomation,
    refreshAuthToken,
    readFreshVariableRows,
    oauth2Config,
    fetchOAuth2Token,
  ])

  // An Authorization Code 401 is shown as-is; the response pane offers this next to it
  // (ADR 026 §3) instead of reopening the sign-in mid-Send.
  const getNewOAuth2Token = useMemo(
    () => (isAuthorizationCode(oauth2Config) ? () => fetchOAuth2Token(oauth2Config) : null),
    [oauth2Config, fetchOAuth2Token],
  )

  return { execute, cancel, isLoading, status, targetReady: isTargeted && isTargetLoaded(), buildRequestPreview: buildRequest, previewAsRecorded, replacedByCurrentSettings, unresolvedVariables, sentEmptyVariables, credentialKeys, getNewOAuth2Token, loginHeldBack: !!preflight?.loginHeldBack }
}
