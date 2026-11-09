import { useCallback, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { formRowsToObject } from '@/lib/serializeBody'
import { interpolate, buildEnvironmentScope, buildVariableMap, buildOverrideMap, unwrapVariableKey } from '@/lib/interpolation'
import { authInjectionKeys, resolveEffectiveAuthConfig } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { rawQueryPairs } from '@/lib/historyRestore'
import { buildExecutionRequest, emptyVariableKeys } from '@/lib/buildExecutionRequest'
import type { BuiltExecutionRequest } from '@/lib/buildExecutionRequest'
import { normalizeHeaderKey, redactSharedRequest, redactSharedResponseHeaders } from '@/lib/headerDedupe'
import { holdsMaskedValue, maskEchoedValues, maskRetypedBodyFields, redactSharedRequestBody, redactSharedResponseBody, sentCredentialValues } from '@/lib/scenarioRunRedaction'
import { isAuthorizationCode, isClientCredentials, oauth2TokenVariable } from '@/lib/oauth2'
import { describeMissingHost, describeUnresolvedUrl } from '@/lib/urlTokens'
import type { EndpointAuthType } from '@/types/endpoint'
import { resolveJsonPath } from '@/lib/jsonPath'
import { useExecutionStore } from '@/stores/executionStore'
import { useJournalStore } from '@/stores/journalStore'
import { useCreateRequestHistoryEntry } from '@/features/history/queries/useRequestHistory'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import {
  useEnvironmentVariableList,
  useUpsertEnvironmentVariable,
  environmentVariableQueryKey,
} from '@/features/variables/queries/useEnvironments'
import { useUpsertGlobalVariable, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { useRefreshAuthToken } from '@/hooks/useRefreshAuthToken'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { hasLoginAutomation as loginLogsIn } from '@/lib/authAreas'
import { useOAuth2Token } from '@/hooks/useOAuth2Token'
import type { ChainRule } from '@/types/chain'
import type { FormBodyRow } from '@/types/request'
import type { EnvironmentVariable, VariableOverride } from '@/types/variable'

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
const EMPTY_DISABLED_HEADERS: string[] = []

interface UseExecuteRequestOptions {
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
  endpointName?: string | null
  endpointId?: string | null
  projectBaseUrl?: string
  /** When true (the URL bar's Base URL toggle switched off), the request is built with
   * no Base URL applied and no auth injected — see `buildExecutionRequest`'s
   * `baseUrlDisabled` for the URL side; auth is suppressed here by overriding every
   * auth input to 'none'/null before it reaches `buildExecutionRequest`, since a
   * different host makes this project's configured/inherited auth meaningless. */
  baseUrlDisabled?: boolean
  queryParams?: Array<{ key: string; value: string; enabled: boolean }> | null
  /** Project the open tab belongs to. Falls back to the sidebar's globally selected project (e.g. scratchpad tabs with no fixed project). */
  projectId?: string | null
  /** A History tab's Send, "as recorded": the request goes out exactly as the tab holds it. No Base
   * URL is applied, no project default headers and no auth are added, no Login Token Automation
   * runs; it is still saved to `endpointId`'s History. `authType`/`authConfig` here are the
   * endpoint's own, used only to decide which credential names are masked in that History row
   * (the tab's own auth is No Auth). */
  recorded?: { authType: EndpointAuthType | undefined; authConfig: AuthConfig | null | undefined }
}

/** The controller of each tab's Send in flight, kept outside the hook: switching tabs remounts the
 * request panel while the Send (and its global loading state) carries on, and the remounted Stop
 * button must still reach it. */
const sendControllers = new Map<string, AbortController>()

export function useExecuteRequest(tabId: string, options: UseExecuteRequestOptions = {}) {
  const {
    authType,
    authConfig,
    endpointName,
    endpointId,
    projectBaseUrl = '',
    baseUrlDisabled: baseUrlOff = false,
    queryParams,
    projectId,
    recorded,
  } = options
  // As recorded, the address is used exactly as typed: the Base URL switch is off for good.
  const baseUrlDisabled = baseUrlOff || !!recorded

  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const formRows = useUIStore((s) => s.formRows[tabId] ?? EMPTY_FORM_ROWS)
  const urlencodedRows = useUIStore((s) => s.urlencodedRows[tabId] ?? EMPTY_FORM_ROWS)
  const pathParams = useUIStore((s) => s.pathParamDrafts[tabId])
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const chainRules = useUIStore((s) => s.chainRules[tabId] ?? EMPTY_CHAIN_RULES)

  const globalSelectedProjectId = useUIStore((s) => s.selectedProjectId)
  const selectedProjectId = projectId ?? globalSelectedProjectId
  // Resolved against this tab's own project, not the raw global `activeEnvironmentId` —
  // otherwise a tab left open across a project switch could dispatch against another
  // project's environment (F-V3, mirrors the fix already applied in useRunScenarioSuite.ts).
  const { environmentId: activeEnvironmentId } = useGoverningEnvironment(selectedProjectId)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED_HEADERS)

  // Server state — TanStack Query is the source of truth for project and env vars
  const { data: projectVarRows = [] } = useProjectVariableList(selectedProjectId)
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: allProjectDefaultHeaders = [] } = useProjectDefaultHeaders(selectedProjectId ?? '')
  // As recorded, the project's default headers are not added: the recorded headers already hold what they added.
  const projectDefaultHeaders = useMemo(() => (recorded ? [] : allProjectDefaultHeaders), [recorded, allProjectDefaultHeaders])
  const { globalScope, overrideScope } = usePersonalVariableScopes(selectedProjectId)
  const isSecretKey = useSecretKeyTest(selectedProjectId)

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
  // That login's Login Token Automation, reused here (not just its own manual "Refresh" button in
  // Project Settings) to auto-refresh a token that's empty before the first send, and
  // to retry exactly once after a 401 — client-side only, matching Phase 6 Guardrail 2
  // ("client stays the only dispatcher"). It needs an active environment, whose own override
  // the token goes to (ADR 039 §4). Scoped to this single-request Send path; a Workflow run
  // logs in once in its pre-flight instead.
  // Never for the login's own login endpoint, so a failing login can still be debugged by sending it.
  const automationLogin =
    !recorded && activeEnvironmentId && loginLogsIn(inherited.login) && endpointId !== inherited.login.login_endpoint_id ? inherited.login : null
  const { refresh: refreshAuthToken, refreshWithResult: logInWithAutomation } = useRefreshAuthToken({
    projectId: selectedProjectId,
    environmentId: activeEnvironmentId,
    projectBaseUrl,
    authConfig: automationLogin,
  })

  // OAuth2 (ADR 026 §3): get a token before Send when none is stored — Client Credentials
  // fetches it, Authorization Code has the user sign in first. Only Client Credentials
  // refetches on a 401; an Authorization Code 401 is shown with **Get new token**.
  // Suppressed with the Base URL toggle, like every other auth.
  const { fetchToken: fetchOAuth2Token, isPending: isFetchingOAuth2Token } = useOAuth2Token({
    projectId: selectedProjectId,
    endpointId: endpointId ?? null,
  })
  const oauth2Config = useMemo(() => {
    if (baseUrlDisabled) return null
    const effective = resolveEffectiveAuthConfig(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
    return isClientCredentials(effective) || isAuthorizationCode(effective) ? effective : null
  }, [baseUrlDisabled, authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig])

  const setLoading = useExecutionStore((s) => s.setLoading)
  const setSuccess = useExecutionStore((s) => s.setSuccess)
  const setError = useExecutionStore((s) => s.setError)
  const setStopped = useExecutionStore((s) => s.setStopped)
  const setAppliedRules = useExecutionStore((s) => s.setAppliedRules)
  const setLastExecutedRequest = useExecutionStore((s) => s.setLastExecutedRequest)
  const setHistorySave = useExecutionStore((s) => s.setHistorySave)
  const tabExecution = useExecutionStore((s) => s.tabs[tabId])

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
    const keys = authInjectionKeys(recorded.authType, recorded.authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
    if (!recordedMasked) return keys
    const query = recordedMasked.request.url.split('?').slice(1).join('?').split('#')[0]
    return {
      headers: [...new Set([...keys.headers, ...Object.entries(recordedMasked.request.headers).filter(([, v]) => holdsMaskedValue(v)).map(([k]) => k)])],
      query: [...new Set([...keys.query, ...rawQueryPairs(query).filter((p) => holdsMaskedValue(p.value)).map((p) => p.key)])],
    }
  }, [recorded, recordedMasked, authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig])

  const isLoading = tabExecution?.status === 'loading' || isFetchingOAuth2Token
  const status = tabExecution?.status ?? 'idle'

  // Aborts the Send in flight (the Stop button), including an OAuth2 token fetch it's waiting on.
  const cancel = useCallback(() => sendControllers.get(tabId)?.abort(), [tabId])

  // Builds the exact `ExecutionRequest` `execute()` would dispatch, without dispatching
  // it — extracted so "Copy/Preview/Edit as cURL" (`RequestPanel.tsx`'s pre-Send fallback)
  // can reuse the real scope-resolution/auth/header/base-URL logic instead of a separate,
  // divergent reimplementation (audit F-B4: the old inline fallback did naive string
  // concatenation for the base URL, never interpolated `{{baseUrl}}`, and carried no
  // project defaults or auth). Returns `null` before the draft initializes.
  const buildRequest = useCallback((fresh?: FreshVariableRows): BuiltExecutionRequest | null => {
    if (!draft) return null

    // Scope resolution order: Session → Your overrides → Active Environment → Project → Global.
    // `fresh` lets execute()'s auto-refresh-and-retry rebuild the request with a
    // just-refreshed token read straight from the query cache (it lands in the env
    // variable, or in the user's own override when that key is overridden), without
    // waiting for this hook's own rows to reflect it on next render.
    const sessionScope = sessionOverrides
    const userOverrideScope = fresh?.overrideRows ? buildOverrideMap(fresh.overrideRows, activeEnvironmentId) : overrideScope
    const envScope = buildEnvironmentScope(fresh?.envVarRows ?? envVarRows, projectVarRows)
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const scopes = [...(fresh?.probe ? [fresh.probe] : []), sessionScope, userOverrideScope, envScope, projectScope, globalScope]

    // Determine effective body string: form/urlencoded rows take precedence over raw draft body
    const rawBody: string | null = (() => {
      if (!BODY_METHODS.has(draft.method)) return null
      if (bodyMode === 'form') {
        const object = formRowsToObject(formRows)
        if (Object.keys(object).length === 0) return null
        return JSON.stringify(object)
      }
      if (bodyMode === 'urlencoded') return null
      return draft.body.trim() ? draft.body : null
    })()
    // Urlencoded rows go to the builder unencoded: it interpolates each one before encoding it.
    const urlencodedBodyRows = BODY_METHODS.has(draft.method) && bodyMode === 'urlencoded'
      ? urlencodedRows.filter((r) => r.enabled && r.key.trim()).map((r) => ({ key: r.key, value: r.value }))
      : null
    // Matches the Content-Type `setBodyMode` already corrects any leftover explicit
    // header to when the user picks this encoder (`lib/store.ts`) — this is the
    // invisible default applied when no explicit header is present at all.
    const defaultContentType = bodyMode === 'urlencoded' ? 'application/x-www-form-urlencoded' : 'application/json'

    const explicitHeaders = draft.headers
      .filter((h) => h.enabled && h.key.trim())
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
    const built = buildExecutionRequest({
      method: draft.method,
      url: draft.url,
      pathParams,
      rawBody,
      urlencodedRows: urlencodedBodyRows,
      explicitHeaders,
      scopes,
      // A different (or absent) Base URL makes this project's configured/inherited auth
      // meaningless — suppressed at the input rather than in `buildExecutionRequest`
      // itself, so every other caller (Workflow runs, dry runs) is unaffected.
      authType: baseUrlDisabled ? 'none' : authType,
      authConfig: baseUrlDisabled ? null : authConfig,
      projectDefaultAuthType: baseUrlDisabled ? 'none' : projectDefaultAuthType,
      projectDefaultAuthConfig: baseUrlDisabled ? null : projectDefaultAuthConfig,
      projectDefaultHeaders,
      disabledProjectHeaderIds: disabledProjectHeaders,
      baseUrl: projectBaseUrl,
      baseUrlDisabled,
      extraQueryParams,
      isSecretKey,
      defaultContentType,
    })
    // The params are interpolated above, before the builder sees them, so their empty
    // variables are found here.
    const paramEmptyKeys = emptyVariableKeys(enabledParams.map((p) => p.value), scopes)
    if (paramEmptyKeys.length === 0) return built
    return { ...built, emptyKeys: [...new Set([...built.emptyKeys, ...paramEmptyKeys])] }
  }, [
    draft,
    bodyMode,
    formRows,
    urlencodedRows,
    sessionOverrides,
    overrideScope,
    activeEnvironmentId,
    envVarRows,
    projectVarRows,
    globalScope,
    disabledProjectHeaders,
    projectDefaultHeaders,
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    projectBaseUrl,
    baseUrlDisabled,
    queryParams,
    pathParams,
    isSecretKey,
  ])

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

  const execute = useCallback(async () => {
    if (isLoading) return
    const controller = new AbortController()
    sendControllers.set(tabId, controller)
    // What the tab showed before this Send — a Stop puts it back instead of reporting a failure.
    const previous = useExecutionStore.getState().tabs[tabId]
    setDispatchedEmptyKeys([])
    let built = buildRequest()
    if (!built) return

    // An explicit Authorization header wins over the configured auth (buildExecutionRequest),
    // so there's no token to fetch for it.
    const usesOAuth2 = !!oauth2Config && !draft?.headers.some(
      (h) => h.enabled && normalizeHeaderKey(h.key) === 'authorization',
    )
    if (usesOAuth2 && oauth2Config) {
      const currentScopes = [
        sessionOverrides,
        overrideScope,
        buildEnvironmentScope(envVarRows, projectVarRows),
        buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
        globalScope,
      ]
      if (!resolveFromScopes(oauth2TokenVariable(oauth2Config), currentScopes).trim()) {
        const fetched = await fetchOAuth2Token(oauth2Config, controller.signal)
        if (controller.signal.aborted) {
          setStopped(tabId, previous)
          return
        }
        if (!fetched.ok) {
          setError(tabId, `OAuth2 token: ${fetched.error}`)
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
      const currentScopes = [
        sessionOverrides,
        overrideScope,
        buildEnvironmentScope(envVarRows, projectVarRows),
        buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
        globalScope,
      ]
      if (!resolveFromScopes(tokenKey, currentScopes).trim()) {
        const refreshed = await logInWithAutomation()
        if (refreshed.ok) {
          const rebuilt = buildRequest(readFreshVariableRows())
          if (rebuilt) built = rebuilt
        } else {
          // The login is named once the project has more than one, as a Workflow run names it.
          const automation = inherited.label ? `Login Token Automation of "${loginForSend.name}"` : 'Login Token Automation'
          setError(tabId, `${automation} couldn't get a token for {{${tokenKey}}}: ${refreshed.error}`)
          return
        }
      }
    }

    // A History tab's body fields the recording held as `[redacted]` are masked again in the History row, and
    // the values typed over them are masked wherever the shared copies hold them, Save as Example's too (SEC-03).
    const retypedBody = (sentBody: string | null) => maskRetypedBodyFields(recordedMasked?.request.body ?? null, sentBody)
    let request = built.request
    let retyped = retypedBody(request.body)
    let bodySecrets = [...built.bodySecretValues, ...retyped.replaced]
    const { unresolvedKeys } = built

    // Block entirely — zero dispatch — when any `{{variable}}`/`{pathParam}` is still
    // unresolved, mirroring the Workflow runner's pre-flight block (`useRunScenarioSuite.ts`)
    // instead of firing a request that would just 401/404 on the literal template text.
    // `RequestPanel.tsx` renders the "Run blocked" banner off this same `unresolvedVariables`
    // value, so the two can never disagree about why nothing was sent.
    if (unresolvedKeys.length > 0) return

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
      setError(tabId, unresolvedMessage)
      return
    }

    setLoading(tabId)
    setDispatchedEmptyKeys(built.emptyKeys)

    setLastExecutedRequest(tabId, request, credentialKeys, bodySecrets)
    let result = await dispatch(request, { signal: controller.signal })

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
          retyped = retypedBody(request.body)
          bodySecrets = [...retryBuilt.bodySecretValues, ...retyped.replaced]
          setLastExecutedRequest(tabId, request, credentialKeys, bodySecrets)
          result = await dispatch(request, { signal: controller.signal })
        }
      }
    } else if (result.response.status === 401 && loginForSend) {
      const refreshed = await refreshAuthToken()
      if (refreshed) {
        const retryBuilt = buildRequest(readFreshVariableRows())
        if (retryBuilt && retryBuilt.unresolvedKeys.length === 0) {
          request = retryBuilt.request
          retyped = retypedBody(request.body)
          bodySecrets = [...retryBuilt.bodySecretValues, ...retyped.replaced]
          setLastExecutedRequest(tabId, request, credentialKeys, bodySecrets)
          result = await dispatch(request, { signal: controller.signal })
        }
      }
    }

    // A request the user stopped is not a result: nothing goes to History or the chain rules,
    // and the tab goes back to what it showed before (also when Stop lands during a 401 retry).
    if (controller.signal.aborted) {
      setStopped(tabId, previous)
      return
    }

    if (result.response.status === 0) {
      setError(tabId, result.response.statusText)
    } else {
      setSuccess(tabId, result.response)
    }

    // Endpoint-scoped runs persist history server-side (Phase 6.2 P1-9) so it's
    // visible to teammates and capped per-endpoint instead of a client-only global
    // cap; scratchpad runs (no endpoint) have nowhere to scope persistence to and
    // keep using the client-only journal.
    // The login this request sent, by name (ADR 039 §8): only when `inherit` resolved to one and the
    // project has more than one, since a lone login is not a choice worth recording. An explicit
    // Authorization header or the Base URL toggle sends none.
    const sentLoginName =
      authType === 'inherit' && !baseUrlDisabled && inherited.label && inherited.login && inherited.login.auth_type !== 'none' &&
      !draft?.headers.some((h) => h.enabled && normalizeHeaderKey(h.key) === 'authorization')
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
      const shared = redactSharedRequest(request, credentialKeys)
      const sentValues = sentCredentialValues(request, credentialKeys)
      const noResponse = result.response.status === 0
      setHistorySave(tabId, { request, saved: 'pending', noResponse })
      // A save that finishes after its tab closed records nothing: `clearTab` already dropped the tab's entry.
      const saveSettled = (saved: 'saved' | 'failed') => {
        if (useUIStore.getState().openTabs.some((t) => t.id === tabId)) setHistorySave(tabId, { request, saved, noResponse })
      }
      createHistoryEntry.mutateAsync({
        method: request.method,
        url: shared.url,
        request_headers: shared.headers,
        // A History tab's body field the recording held as `[redacted]` is masked again, whatever its name.
        request_body: redactSharedRequestBody(retyped.body, [...bodySecrets, ...sentValues]),
        response_status_code: result.response.status,
        response_headers: redactSharedResponseHeaders(result.response.headers, credentialKeys.headers),
        response_body: redactSharedResponseBody(maskEchoedValues(result.response.body, retyped.replaced), [...sentValues, ...bodySecrets]),
        duration_ms: result.response.durationMs,
        ...(sentLoginName ? { auth_login_name: sentLoginName } : {}),
      }).then(
        () => saveSettled('saved'),
        () => saveSettled('failed'),
      )
    } else {
      addEntry({
        id: crypto.randomUUID(),
        endpointName: endpointName ?? null,
        endpointId: null,
        method: request.method,
        url: request.url,
        status: result.response.status,
        durationMs: result.response.durationMs,
        timestamp: new Date().toISOString(),
        ...(sentLoginName ? { loginName: sentLoginName } : {}),
        request,
        response: result.response,
      })
    }

    // Apply post-request chain rules: extract JSON path values into variables
    if (chainRules.length > 0 && result.response.body) {
      let parsed: unknown = null
      try {
        parsed = JSON.parse(result.response.body)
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
          tabId,
          dispatched.filter((_, i) => outcomes[i].status === 'fulfilled').map((d) => d.rule),
        )
      }
    }
  }, [
    buildRequest,
    isLoading,
    tabId,
    selectedProjectId,
    activeEnvironmentId,
    endpointName,
    endpointId,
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
    baseUrlDisabled,
    inherited,
    upsertGlobalVariable,
    upsertProjectVariable,
    upsertEnvVariable,
    automationLogin,
    automationTokenKey,
    logInWithAutomation,
    refreshAuthToken,
    sessionOverrides,
    overrideScope,
    envVarRows,
    projectVarRows,
    globalScope,
    readFreshVariableRows,
    draft,
    oauth2Config,
    fetchOAuth2Token,
  ])

  // An Authorization Code 401 is shown as-is; the response pane offers this next to it
  // (ADR 026 §3) instead of reopening the sign-in mid-Send.
  const getNewOAuth2Token = useMemo(
    () => (isAuthorizationCode(oauth2Config) ? () => fetchOAuth2Token(oauth2Config) : null),
    [oauth2Config, fetchOAuth2Token],
  )

  return { execute, cancel, isLoading, status, buildRequestPreview: buildRequest, unresolvedVariables, sentEmptyVariables, credentialKeys, getNewOAuth2Token }
}
