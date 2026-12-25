import { useState, useEffect, useEffectEvent, useMemo, useRef, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { requestPaneLayout, useHasSent, MIN_REQUEST_HEIGHT, MIN_RESPONSE_HEIGHT } from '@/lib/requestPaneLayout'
import { useExecutionStore } from '@/stores/executionStore'
import type { WorkspaceTab } from '@/lib/store'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import { buildExampleDraftSeed, exampleSavedResponse } from '@/lib/exampleDraftSeed'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useFieldListForDTO, useFieldListForEndpoint, useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useExecuteRequest } from '@/hooks/useExecuteRequest'
import { useCompareSend, type CompareTarget } from '@/hooks/useCompareSend'
import { CompareResponses } from './CompareResponses'
import { CompareSender } from './CompareSender'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { authInjectionKeys, resolveEffectiveAuthConfig } from '@/lib/authInjector'
import { useSaveEndpointDraft } from '@/hooks/useSaveEndpointDraft'
import { useProductionRunGuard } from '@/hooks/useProductionRunGuard'
import { useReplayEnvironment } from '@/hooks/useReplayEnvironment'
import { useHistoryAuth } from '@/hooks/useHistoryAuth'
import { useRequestChanges } from '@/hooks/useRequestChanges'
import { HistorySendMode } from '@/components/journal/HistorySendMode'
import { HistoryAddressStrip } from '@/components/journal/HistoryAddressStrip'
import { HistoryChangesContext, changedSectionsOf, type HistoryChanges } from '@/components/journal/HistoryChangesContext'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { changeLineText, type RequestChangeLine, type RequestSnapshot } from '@/lib/requestChanges'
import { buildHistoryBaseline } from '@/lib/historyTab'
import { HistoryLoadChip } from '@/components/journal/HistoryLoadChip'
import { describeAuthSource, describeCurrentSettings, queryNamesOf } from '@/lib/historySettings'
import { useSendActiveRequestCommand } from '@/hooks/useSendActiveRequestCommand'
import { useContractSampleMerge } from '@/hooks/useContractSampleMerge'
import { useIsSourceManaged, useKeepsSourceFields } from '@/features/projects/queries/useProjectIntegrations'
import { tryTriggerEasterEgg } from '@/lib/funMode'
import { MethodSelector } from './MethodSelector'
import { parseQueryString } from './ParamsEditor'
import { URLBar } from './URLBar'
import { RequestEditors } from './RequestEditors'
import { EmptyVariablesNote } from './EmptyVariablesNote'
import { RedactedPlaceholderNote } from './RedactedPlaceholderNote'
import { redactedPlaceholderFields } from '@/lib/redactedPlaceholderFields'
import { NotSavedHint } from './NotSavedHint'
import { pickPathParams } from '@/lib/urlTokens'
import { getParamsBasePath } from '@/lib/urlUtils'
import { openingBodyMode } from '@/lib/serializeBody'
import { buildCurrentFormState, savedFormStateFromEndpoint, diffEndpointFormState, schemaSeedBaseline } from '@/lib/endpointDraftDiff'
import type { DraftFieldChange } from '@/lib/endpointDraftDiff'
import { ResponseViewer } from '@/components/response/ResponseViewer'
import { ResponseSideMenu } from '@/components/response/ResponseSideMenu'
import { useResponseFullScreen } from '@/hooks/useResponseFullScreen'
import { FullScreenControls } from '@/components/response/FullScreenControls'
import { ArrowRight, BookmarkPlus, X, AlertTriangle, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { playEffect } from '@/lib/sakuga'
import { OAuth2SignInNotice } from './OAuth2SignInNotice'
import { LogInAgainButton } from './LogInAgainButton'
import { buildCurl } from '@/lib/buildCurl'
import { buildSnippet, type SnippetFormat } from '@/lib/buildSnippet'
import { curlSourceRequest, draftFromParsedCurl } from '@/lib/curlDraft'
import { SaveAsExampleModal } from './SaveAsExampleModal'
import { ExtractResourceDialog } from '@/features/resources/components/ExtractResourceDialog'
import { CurlPreviewPanel } from './CurlPreviewPanel'
import { CurlEditMode } from './CurlEditMode'
import type { ParsedCurl } from '@/lib/parseCurl'
import { responseSnapshotOf } from '@/lib/exampleContractDrift'
import type { ExampleContractSnapshot } from '@/types/example'
import type { BaseUrlSource } from '@/lib/interpolation'
import { parseJsonContainer } from '@/lib/readableJson'
import { chainRulesFromEndpoint } from '@/lib/chainRules'
import { copyToClipboard } from '@/lib/clipboard'

interface RequestPanelProps {
  tab: WorkspaceTab
  /** "May edit this project" (ADR 025): without it Ctrl/Cmd+S saves nothing (the server would refuse). */
  canEdit: boolean
  resolvedBaseUrl?: string
  /** Resolved base URL value for the URL bar chip to *display* — see WorkspacePage.tsx. */
  displayBaseUrl?: string
  displayBaseUrlSource?: BaseUrlSource
  onNavigateToContract?: () => void
  /** Opens the Contract tab and highlights the given field on the linked resource —
   * forwarded to the response tree's "View in contract" leaf action (2026-08-20 UX
   * audit §19/§20). Omitted disables the action. */
  onNavigateToContractField?: (resourceId: string, fieldName: string) => void
  onOpenBaseUrlSettings?: () => void
  /** Chip CTA when an environment variable (not Project Settings) is authoritative — see P0-1. */
  onOpenBaseUrlVariable?: () => void
  /** An endpoint tab right after History's Load into Run: the tab as it was before (the editors mark what the load
   *  changed against it), the hidden values the load kept, and the path warnings; `onDismiss` clears the marks. */
  historyLoad?: { before: RequestSnapshot; kept: RequestChangeLine[]; pathWarnings: string[]; onDismiss: () => void }
  /** With a split open every pane mounts its own panel; only the focused pane's panel answers the page-wide shortcuts
   *  (Ctrl+Enter, Ctrl+S, Ctrl+Shift+C, Ctrl+E). */
  isFocusedPane?: boolean
}

const EMPTY_FORM_CHANGES: DraftFieldChange[] = []

export function RequestPanel({
  tab,
  canEdit,
  resolvedBaseUrl = '',
  displayBaseUrl = '',
  displayBaseUrlSource = 'none',
  onNavigateToContract,
  onNavigateToContractField,
  onOpenBaseUrlSettings,
  onOpenBaseUrlVariable,
  historyLoad,
  isFocusedPane = true,
}: RequestPanelProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)
  // An Example's own tab: a request against `endpoint`, seeded from the example instead of
  // the endpoint's saved draft, and never diffed against / saved back to the endpoint.
  const isExampleTab = tab.type === 'example'
  // A History tab: a request against `endpoint`, seeded from the recorded history entry, editable
  // but never saved back to the endpoint. Send replays it as recorded (no Base URL, project default
  // headers or auth added) and saves the result to the endpoint's own History.
  const isHistoryTab = tab.type === 'history'
  // A scratch copy of an endpoint or example — edits are never persisted.
  const isScratchCopy = isExampleTab || isHistoryTab
  // The recorded row a History tab was opened from, kept by the tab (`recordedEntries`): Save as Example
  // keeps its request until the tab sends one of its own.
  const recordedEntry = useExecutionStore((s) => (isHistoryTab ? s.recordedEntries[tab.id] : undefined))
  const { data: examples } = useExampleList(isExampleTab ? tab.endpointId : null)
  const example = isExampleTab ? examples?.find((e) => e.id === tab.exampleId) : undefined
  // A source-managed endpoint's Form shows every request field: the team's saved value, else the
  // contract's sample (ADR 038 §4). An Example's tab keeps the example's own body.
  const managed = useIsSourceManaged(isScratchCopy ? null : endpoint)
  useContractSampleMerge(tab.id, tab.endpointId, managed)
  // The diff follows what Save writes: an imported endpoint keeps sync's method, path and query
  // keys until its project is known to have no integration (useSaveEndpointDraft does the same).
  const keepsSourceFields = useKeepsSourceFields(isScratchCopy ? null : endpoint)

  const initDraft = useUIStore((s) => s.initDraft)
  const seededResponseVersion = useRef<string | null>(null)
  const syncDraftFromServer = useUIStore((s) => s.syncDraftFromServer)
  const replaceDraft = useUIStore((s) => s.replaceDraft)
  const draftMethod = useUIStore((s) => s.requestDrafts[tab.id]?.method)
  const draftUrl = useUIStore((s) => s.requestDrafts[tab.id]?.url)
  // Full draft pieces, for the unsaved-changes diff below — each is reference-stable
  // across renders until the store actually updates it, so this is safe to read
  // directly (matches the pattern useSaveEndpointDraft already uses).
  const draft = useUIStore((s) => s.requestDrafts[tab.id])
  const queryParamDraft = useUIStore((s) => s.queryParamDrafts[tab.id])
  const pathParamDraft = useUIStore((s) => s.pathParamDrafts[tab.id])
  const authDraft = useUIStore((s) => s.authDrafts[tab.id])
  const bodyModeDraft = useUIStore((s) => s.bodyModes[tab.id])
  const formRowsDraft = useUIStore((s) => s.formRows[tab.id])
  const urlencodedRowsDraft = useUIStore((s) => s.urlencodedRows[tab.id])
  const multipartRowsDraft = useUIStore((s) => s.multipartRows[tab.id])
  const chainRulesDraft = useUIStore((s) => s.chainRules[tab.id])
  const requestResponseSplit = useUIStore((s) => s.requestResponseSplit)
  const hasSent = useHasSent(tab.id)
  const setRequestResponseSplit = useUIStore((s) => s.setRequestResponseSplit)
  const contractNudgeDismissed = useUIStore((s) => s.dismissedContractNudges[tab.id] ?? false)
  const dismissContractNudge = useUIStore((s) => s.dismissContractNudge)
  const setSubTab = useUIStore((s) => s.setActiveSubTab)
  const pinTab = useUIStore((s) => s.pinTab)
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const saveStatus = useUIStore((s) => s.saveStatus[tab.id])
  const setDraftChanges = useUIStore((s) => s.setDraftChanges)
  const setQueryParamDraft = useUIStore((s) => s.setQueryParamDraft)
  const focusVariablesPanelOnKey = useUIStore((s) => s.focusVariablesPanelOnKey)
  const baseUrlDisabled = useUIStore((s) => s.baseUrlDisabled[tab.id] ?? false)
  const toggleBaseUrlDisabled = useUIStore((s) => s.toggleBaseUrlDisabled)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tab.id])
  // A History tab's send choice: as recorded (the default), or the current settings swapped in. Per tab.
  const sendMode = useUIStore((s) => (isHistoryTab ? s.historySendModes[tab.id] ?? 'recorded' : 'recorded'))
  const setHistorySendMode = useUIStore((s) => s.setHistorySendMode)
  const sendsCurrent = isHistoryTab && sendMode === 'current'

  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(tab.projectId)
  const { save: saveEndpointDraft } = useSaveEndpointDraft(tab.id, tab.projectId, isScratchCopy ? undefined : endpoint)

  // Phase 6.2 P2-7 — same data sources EndpointSummaryCard/ContractView already warm for
  // this tab (docs/rules/frontend.md "EndpointSummaryCard Rules") — a cache hit in the
  // common case, used to build the contract snapshot passed into SaveAsExampleModal below.
  const { data: dto } = useDTOQuery(tab.endpointId)
  const { data: dtoFields } = useFieldListForDTO(dto?.id)
  const { data: resources } = useResourceList(tab.projectId)
  const linkedResource = resources?.find((r) => r.id === endpoint?.resource_id)
  const { data: resourceFields } = useFieldListForResource(linkedResource?.id)
  const { data: extraFields } = useFieldListForEndpoint(linkedResource ? endpoint?.id : null)
  const contractSnapshot: ExampleContractSnapshot = {
    dto: dto ? (dtoFields ?? []).map((f) => ({ name: f.name, type: f.type })) : null,
    resource: linkedResource ? (resourceFields ?? []).map((f) => ({ name: f.name, type: f.type })) : null,
    response: linkedResource ? responseSnapshotOf(endpoint, extraFields) : null,
  }

  // Draft-vs-saved diff — the single source of truth for the unsaved-changes dot
  // (`formChanges.length > 0`) and its hover tooltip (the change list itself), fixing
  // the old "6 independent flags, 1 shared reset" design where a stale-cache refetch
  // could silently re-trip one flag right after a real save (see `endpointDraftDiff.ts`).
  // `draft` gates on the tab actually having been seeded (RequestPanel's initDraft
  // effect below) — before that, there's nothing meaningful to diff yet.
  const formChanges = useMemo(() => {
    if (!endpoint || !draft) return EMPTY_FORM_CHANGES
    return diffEndpointFormState(
      buildCurrentFormState(endpoint, {
        draft,
        queryParamDraft,
        pathParamDraft,
        authDraft,
        bodyMode: bodyModeDraft,
        formRows: formRowsDraft,
        urlencodedRows: urlencodedRowsDraft,
        multipartRows: multipartRowsDraft,
        chainRules: chainRulesDraft,
        sourceManaged: keepsSourceFields,
      }),
      // The Body Form fills itself from the request schema on a first open (BodyEditor); a source-managed
      // endpoint's Form shows the contract's samples instead, which are never saved.
      savedFormStateFromEndpoint(endpoint, bodyModeDraft, keepsSourceFields ? undefined : schemaSeedBaseline(dtoFields ?? [], formRowsDraft)),
    )
  }, [endpoint, draft, queryParamDraft, pathParamDraft, authDraft, bodyModeDraft, formRowsDraft, urlencodedRowsDraft, multipartRowsDraft, chainRulesDraft, keepsSourceFields, dtoFields])

  // Send uses the auth the Auth tab shows, unsaved edits included — like the URL, params
  // and headers. The draft's config may carry a stale `type` after a type switch;
  // resolveEffectiveAuthConfig takes the type from `authType`.
  const sendAuthType = authDraft?.authType ?? endpoint?.auth_type
  const sendAuthConfig = authDraft?.config ?? endpoint?.auth_config

  // What `inherit` sends here: the viewer's active login in this endpoint's area (ADR 039), the
  // same resolution Send makes.
  const inherited = useInheritedAuth(tab.projectId, endpoint?.id)
  const projectDefaultAuthType = inherited.authType
  const projectDefaultAuthConfig = inherited.authConfig
  // A History tab's own auth is seeded to No Auth, so Save as Example from one masks by the
  // endpoint's own auth (as the History row does): a row still holding an API key in its URL is masked.
  const endpointCredentialKeys = useMemo(
    () => authInjectionKeys(endpoint?.auth_type, endpoint?.auth_config, projectDefaultAuthType, projectDefaultAuthConfig),
    [endpoint?.auth_type, endpoint?.auth_config, projectDefaultAuthType, projectDefaultAuthConfig],
  )

  // A History tab sends to the recorded address, unless the user chose the current environment: then its Send swaps
  // in the selected environment's address (for a recorded address on one of the project's environments) and the
  // project's default headers. Which credential it carries is chosen apart from that (`useHistoryAuth`): the current
  // login by default when the recording's own is hidden. The endpoint's auth also decides which credential names
  // the History row it saves masks.
  const historyAuth = useHistoryAuth(tab, endpoint)
  const { environmentHosts, hostsSettled } = historyAuth
  const replayAs = useMemo(
    () => (isHistoryTab
      ? { authType: endpoint?.auth_type, authConfig: endpoint?.auth_config, auth: historyAuth.sendAuth, ownedOrigins: historyAuth.environmentOrigins, ...(sendsCurrent ? { current: { environmentHosts, hostsSettled } } : {}) }
      : undefined),
    [isHistoryTab, endpoint?.auth_type, endpoint?.auth_config, historyAuth.sendAuth, historyAuth.environmentOrigins, sendsCurrent, environmentHosts, hostsSettled],
  )
  // An endpoint tab's Send fills an empty query parameter with its contract sample; a History or Example tab
  // sends its recorded address as it is.
  const queryParamDocs = endpoint?.query_param_docs
  const querySamples = useMemo(
    () => isScratchCopy ? undefined : new Map((queryParamDocs ?? []).flatMap((doc) => doc.sample ? [[doc.key, doc.sample] as const] : [])),
    [isScratchCopy, queryParamDocs],
  )
  // The second Send of a comparison takes these too, so the two differ by their environment only.
  const sendOptions = {
    recorded: replayAs,
    authType: sendAuthType,
    authConfig: sendAuthConfig,
    endpointName: endpoint?.name,
    endpointId: endpoint?.id ?? null,
    waitSeconds: endpoint?.wait_seconds,
    projectBaseUrl: resolvedBaseUrl,
    baseUrlDisabled,
    projectId: tab.projectId,
    querySamples,
    // queryParams intentionally omitted: ParamsEditor syncs rows into the URL bar
    // draft directly (?key=val), so useExecuteRequest resolves them via interpolate(url).
  }
  const { execute, cancel, isLoading, buildRequestPreview, previewAsRecorded, replacedByCurrentSettings, unresolvedVariables, sentEmptyVariables, credentialKeys, getNewOAuth2Token, loginHeldBack } = useExecuteRequest(tab.id, sendOptions)

  const responseResult = useExecutionStore((s) => s.tabs[tab.id]?.response ?? null)
  const lastExecutedRequest = useExecutionStore((s) => s.tabs[tab.id]?.lastExecutedRequest ?? null)
  // A History tab shows the recording until its first Send puts its own request in `lastExecutedRequest`
  // (the recording is linked there on opening, so Copy as cURL and the preview use it until then).
  const showsRecording = !!recordedEntry && lastExecutedRequest === recordedEntry.request
  // What the tab's own Send last did (its History save, keyed to the very request it sent): the credential it
  // really carried, which Log in again is judged by, whatever the tab's choice is by now.
  const lastHistorySave = useExecutionStore((s) => s.historySaves[tab.id])
  const ownSave = lastHistorySave && lastHistorySave.request === lastExecutedRequest ? lastHistorySave : null
  // "Save as Resource" needs a shape to save — an HTML/text 2xx gets neither CTA
  // (2026-10-05 UX audit UX-response-extract-nonjson).
  const responseBody = responseResult?.body
  const responseHasJsonShape = useMemo(() => !!responseBody && parseJsonContainer(responseBody).ok, [responseBody])
  const responseIs2xx = !!responseResult && responseResult.status >= 200 && responseResult.status < 300
  // An Example tab that has not sent yet only shows the response the example was saved with: nothing to save from it.
  const showsSavedExample = isExampleTab && lastExecutedRequest === null
  const canSaveAsResource = responseIs2xx && responseHasJsonShape && !showsSavedExample
  // A synced endpoint's response Resource is the sender's: a hand-made link would be overwritten by
  // the next push, and linking one needs edit rights, so neither gets the Resource actions. They get
  // the example nudge instead — Examples are open to every member (ADR 025), team layer, kept by syncs.
  // An Example's own tab leaves `managed` false (it keeps the example's body), but the endpoint is still sync's.
  const endpointManaged = useIsSourceManaged(endpoint)
  const resourceActionsAllowed = canEdit && !endpointManaged
  // Only a response with something in it is worth an example (204s and empty 2xx bodies are not).
  const responseHasBody = !!responseBody?.trim()
  const exampleNudgeCandidate = responseIs2xx && responseHasBody && !showsSavedExample && !isScratchCopy && !!endpoint && !endpoint.resource_id && !resourceActionsAllowed
  const { data: endpointExamples } = useExampleList(exampleNudgeCandidate && !contractNudgeDismissed ? tab.endpointId : null)

  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [extractOpen, setExtractOpen] = useState(false)
  // The summary card's "Use this response" asks this tab's panel to open the extract dialog. Adjusted while
  // rendering and remembered per request number, so a remount never replays an old one.
  const extractRequest = useUIStore((s) => s.extractRequest)
  const [handledExtractRequest, setHandledExtractRequest] = useState(extractRequest?.n ?? 0)
  if (extractRequest && extractRequest.n !== handledExtractRequest) {
    setHandledExtractRequest(extractRequest.n)
    if (extractRequest.tabId === tab.id) setExtractOpen(true)
  }
  const [curlCopied, setCurlCopied] = useState(false)
  const [curlPreviewOpen, setCurlPreviewOpen] = useState(false)
  const [curlEditMode, setCurlEditMode] = useState(false)
  // Set only by a Send attempt that was actually blocked (mirrors the Workflow runner's
  // `run.status === 'blocked'` — the banner appears in response to a click, not proactively
  // on every unresolved variable, since a always-on warning already lives in TopBar's badge).
  const [sendBlocked, setSendBlocked] = useState(false)
  // Set by a Send that stopped because the request still holds `[redacted]` placeholders
  // (UX-send-redacted-placeholder); the note re-checks the request on every render, so it goes
  // away once the user types the real values.
  const [redactedPaused, setRedactedPaused] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const requestPaneRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)
  const curlTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Full-screen response (UX-response-fullscreen): the workspace chrome is hidden by WorkspacePage, this panel
  // keeps the slim request bar and the response, and the editors move to the side menu. The tab's drafts are the
  // same either way, so entering and leaving loses nothing.
  const {
    fullScreen, enterFullScreen, leaveFullScreen, sideMenuOpen, setSideMenuOpen, closeSideMenu, narrowWindow,
    fullScreenButtonRef, sideMenuToggleRef, sideMenuId, regionProps,
  } = useResponseFullScreen(tab.id, containerRef, curlPreviewOpen || curlEditMode)

  // A note's link to an editor tab must be seen: with the response full screen that means the side menu is open.
  function showSubTab(sub: Parameters<typeof setSubTab>[1]) {
    // The swipe runs on the strip when it is on screen (not in a full-screen response whose side menu is closed).
    const strip = containerRef.current?.querySelector('[role="tablist"][aria-label="Request sections"]')
    const to = strip?.querySelector(`[data-sub-tab="${sub}"]`)
    const from = strip?.querySelector('[role="tab"][aria-selected="true"]') ?? null
    if (to && to !== from) void playEffect(to, 'subtab-switch', { from })
    setSubTab(tab.id, sub)
    if (fullScreen) setSideMenuOpen(true)
  }

  function handleApplyCurl(parsed: ParsedCurl) {
    // `-u user:pass` becomes the literal Authorization header curl sends (F-A9), never saved auth.
    replaceDraft(tab.id, draftFromParsedCurl(parsed))
    setCurlEditMode(false)
  }

  function handlePasteCurl(parsed: ParsedCurl) {
    handleApplyCurl(parsed)
    // Save reads `queryParamDrafts`, not the address; only ParamsEditor writes it on a URL edit —
    // and it is unmounted while another sub-tab (Body on a POST) is open. `parsed.url` is the
    // raw address URL the paste passed in, query string included.
    setQueryParamDraft(tab.id, parseQueryString(parsed.url))
  }

  function handleSendFromCurl(parsed: ParsedCurl) {
    handleApplyCurl(parsed)
    // Sent once the new draft has rendered: the ref holds the handleSend built from it, so its
    // unresolved-variable and `[redacted]` checks read the request that will go out.
    setTimeout(() => handleSendRef.current(), 0)
  }

  // Pre-flight refusal for single-request Send (2026-08-20 UX audit §19-4) — mirrors the
  // Workflow runner's blocking banner instead of firing a request that would just 401/404
  // on literal `{{var}}` text. `execute()` already no-ops when unresolved, independent of
  // this wrapper; this only drives whether the banner below is shown. Stable via useCallback
  // so the Ctrl+Enter effect below doesn't re-subscribe its listener on every render.
  // No separate "clear the banner" effect is needed — the banner's own render condition
  // already re-checks `unresolvedVariables.length > 0` on every render, so it disappears
  // the moment the variable resolves without `sendBlocked` itself needing to be reset.
  // A write Send at a production-like environment asks first, once per login session
  // (UX-env-prod-send-unguarded). The method is read from the store, not this render, so
  // Send from Edit as cURL (which calls this right after replacing the draft) sees the new one.
  const { guard: guardProductionRun, dialog: productionRunDialog } = useProductionRunGuard(tab.projectId)
  // A History tab's Send goes to the address it holds, which can belong to another environment than the
  // selected one: the guard asks about that one when it looks like production (owner preference 11), and
  // falls back to the selected environment when the host names none; the tab names it before Send. While an
  // environment's address is still loading or failed to load, a write asks as for production.
  // Whichever way the tab sends, this is the address that goes out (with the current environment, the selected
  // environment's), so the check judges it in both.
  // Memoised on the builders, which change with every input a request is built from, so a memo here is never
  // stale: building the request is the costly part and several parts of this render read it.
  const currentPreview = useMemo(() => (isHistoryTab ? buildRequestPreview() : null), [isHistoryTab, buildRequestPreview])
  const replayAddress = currentPreview?.request.url ?? null
  const replayEnvironment = useReplayEnvironment(tab.projectId, replayAddress, isHistoryTab)
  // What was swapped in against the recording, in words, for the change chip's hover and screen readers: the
  // address the recording would have gone to against the one it now goes to, and where the credentials and
  // default headers come from. Names only: a login's token, a default header's value and any query string are
  // never printed.
  const recordedPreview = useMemo(() => (isHistoryTab ? previewAsRecorded() : null), [isHistoryTab, previewAsRecorded])
  const recordedEnvironment = useReplayEnvironment(tab.projectId, recordedPreview?.request.url ?? null, isHistoryTab)
  // The login held back from an address that is none of the project's environments is not sent, whatever the choice says.
  const sentAuth = loginHeldBack && historyAuth.sendAuth === 'login' ? 'none' : historyAuth.sendAuth
  const ownAuthKeys = useMemo(
    () => authInjectionKeys(sendAuthType, sendAuthConfig, projectDefaultAuthType, projectDefaultAuthConfig),
    [sendAuthType, sendAuthConfig, projectDefaultAuthType, projectDefaultAuthConfig],
  )
  const authKeys = useMemo(() => {
    if (!isHistoryTab) return baseUrlDisabled ? { headers: [], query: [] } : endpointCredentialKeys
    if (sentAuth === 'none' || (sendsCurrent && baseUrlDisabled)) return { headers: [], query: [] }
    return sentAuth === 'own' ? ownAuthKeys : endpointCredentialKeys
  }, [isHistoryTab, baseUrlDisabled, endpointCredentialKeys, sentAuth, sendsCurrent, ownAuthKeys])
  const recordedEnvironmentName = recordedEnvironment.uncertain ? null : recordedEnvironment.labelName
  const currentEnvironmentName = replayEnvironment.uncertain ? null : replayEnvironment.labelName
  // Who sends the credential: the login for the endpoint's own auth, a token set in this tab, or nobody.
  const addedAuthSource = sentAuth === 'login' ? describeAuthSource(endpoint?.auth_type, inherited) : sentAuth === 'own' ? 'your own token' : null
  const enabledDefaultHeaderNames = useMemo(
    () => (sendsCurrent ? projectDefaultHeaders.filter((h) => !(disabledProjectHeaders ?? []).includes(h.id)).map((h) => h.key) : []),
    [sendsCurrent, projectDefaultHeaders, disabledProjectHeaders],
  )
  const settingsLines = useMemo(() => (isHistoryTab && currentPreview && recordedPreview
    ? describeCurrentSettings({
        recordedUrl: recordedPreview.request.url,
        currentUrl: currentPreview.request.url,
        recordedEnvironment: recordedEnvironmentName,
        currentEnvironment: currentEnvironmentName,
        addressNote: currentPreview.addressNote,
        authSource: addedAuthSource,
        authHeaderNames: authKeys.headers,
        authQueryNames: authKeys.query,
        defaultHeaderNames: enabledDefaultHeaderNames,
        replacedHeaderNames: replacedByCurrentSettings.headerNames,
        replacedQueryNames: replacedByCurrentSettings.queryNames,
        recordedHeaderNames: Object.keys(recordedPreview.request.headers),
        currentHeaderNames: Object.keys(currentPreview.request.headers),
        recordedQueryNames: queryNamesOf(recordedPreview.request.url),
        currentQueryNames: queryNamesOf(currentPreview.request.url),
      })
    : []),
  [isHistoryTab, currentPreview, recordedPreview, recordedEnvironmentName, currentEnvironmentName, addedAuthSource, authKeys, enabledDefaultHeaderNames, replacedByCurrentSettings])

  // What differs from the recording (a History tab) or from the tab before a History load (an endpoint tab), marked on
  // the rows of the editors (here and in the full-screen side menu) through this context; the row-level lines plus
  // each setting swapped in count towards the one chip.
  const historyBaseline = useMemo(() => (isHistoryTab && recordedEntry ? buildHistoryBaseline(recordedEntry) : null), [isHistoryTab, recordedEntry])
  const baseline = isHistoryTab ? historyBaseline : historyLoad?.before ?? null
  const keptByLoad = historyLoad?.kept
  const { lines: changeLines, revert: revertChange, revertAll: revertRequest } = useRequestChanges(tab.id, baseline, keptByLoad)
  const setHistoryAuthMode = useUIStore((s) => s.setHistoryAuthMode)
  const authChanged = isHistoryTab && sentAuth !== 'none'
  const defaultHeadersSwapped = enabledDefaultHeaderNames.length > 0
  const historyChanges = useMemo<HistoryChanges | null>(() => {
    if (!baseline) return null
    const shownLines = changeLines.filter((l) => l.kind !== 'kept')
    return {
      lines: changeLines,
      count: shownLines.length + settingsLines.length,
      descriptions: [...changeLines.map(changeLineText), ...settingsLines],
      sections: changedSectionsOf(changeLines, authChanged, defaultHeadersSwapped),
      baselineName: isHistoryTab ? 'the recording' : 'the tab before the load',
      loginHeldBack: isHistoryTab && loginHeldBack,
      authChanged,
      defaultHeadersSwapped,
      revert: revertChange,
    }
  }, [baseline, isHistoryTab, loginHeldBack, changeLines, settingsLines, authChanged, defaultHeadersSwapped, revertChange])
  // The chip's click: the whole request back to the baseline; a History tab also goes back to the recorded
  // address with no credential added.
  const handleRevertAll = useCallback(() => {
    revertRequest()
    if (isHistoryTab) {
      setHistorySendMode(tab.id, 'recorded')
      setHistoryAuthMode(tab.id, 'none')
    }
    // The chip goes with the changes it reverted: focus moves to the address field, not to the page.
    requestAnimationFrame(() => containerRef.current?.querySelector<HTMLElement>('[aria-label="Request URL"]')?.focus())
  }, [revertRequest, isHistoryTab, setHistorySendMode, setHistoryAuthMode, tab.id])
  const { targets: compareTargets, comparison, secondBusy, sendBoth, cancelSecond, dropComparison, dialog: compareDialog } = useCompareSend({ tabId: tab.id, projectId: tab.projectId, execute, guard: guardProductionRun })
  // The second environment of a Send paused on `[redacted]`, so Send anyway still sends to both.
  const [pausedTarget, setPausedTarget] = useState<CompareTarget | undefined>(undefined)
  const sendChecked = useCallback((target?: CompareTarget) => {
    setSendBlocked(false)
    setRedactedPaused(false)
    if (target) {
      sendBoth(target)
      return
    }
    const method = useUIStore.getState().requestDrafts[tab.id]?.method ?? 'GET'
    const send = () => {
      // Nothing is sent while this tab's own Send is in flight, so its comparison stays.
      if (!isLoading) dropComparison()
      void execute()
    }
    guardProductionRun({ kind: 'send', method }, send, replayEnvironment.environmentName !== null || replayEnvironment.uncertain ? replayEnvironment : undefined)
  }, [execute, isLoading, tab.id, guardProductionRun, replayEnvironment, sendBoth, dropComparison])
  const handleSend = useCallback((target?: CompareTarget) => {
    if (unresolvedVariables.length > 0) {
      setSendBlocked(true)
      return
    }
    // A field History or an Example masked, and that neither the tab nor the endpoint could fill
    // back in, would go out as the text `[redacted]`: stop and say which, with Send anyway.
    if (redactedPlaceholderFields(buildRequestPreview()?.request).length > 0) {
      setSendBlocked(false)
      setRedactedPaused(true)
      setPausedTarget(target)
      return
    }
    sendChecked(target)
  }, [unresolvedVariables, buildRequestPreview, sendChecked])
  // Search everywhere's "Send request" command — the same guarded path as the Send button.
  useSendActiveRequestCommand(tab.id, handleSend)
  const handleSendRef = useRef(handleSend)
  useEffect(() => {
    handleSendRef.current = handleSend
  }, [handleSend])

  // Falls back to the live draft (not an empty request) when nothing has been sent yet,
  // so Copy/Preview/Edit as cURL reflect exactly what Send would actually fire —
  // `buildRequestPreview` is the same scope-resolution/auth/header/base-URL builder
  // `execute()` dispatches with, just not dispatched (audit F-B4: the old inline fallback
  // string-concatenated the raw, un-interpolated base URL, carried draft headers only —
  // no project defaults or auth — and so silently diverged from what one Send later would
  // produce). Only reachable before `draftMethod` is set (i.e. before `initDraft` runs),
  // which the render guard below never lets through to any UI that uses this value.
  // Memoized so a built-in (`{{$guid}}`, …) keeps one value until the request changes, not one per render.
  const draftFallbackMethod = draftMethod ?? endpoint?.method ?? 'GET'
  const draftFallbackUrl = (baseUrlDisabled ? '' : (resolvedBaseUrl || '')) + (draftUrl ?? endpoint?.path ?? '')
  const draftAsCurlRequest = useMemo(
    () => curlSourceRequest(buildRequestPreview()?.request, draftFallbackMethod, draftFallbackUrl),
    [buildRequestPreview, draftFallbackMethod, draftFallbackUrl],
  )
  const redactedFields = redactedPaused ? redactedPlaceholderFields(draftAsCurlRequest) : []
  async function handleCopyCurl(format: SnippetFormat = 'curl', anchor?: Element | null) {
    const request = lastExecutedRequest ?? draftAsCurlRequest
    if (!(await copyToClipboard(buildSnippet(request, format), anchor))) return
    if (curlTimerRef.current) clearTimeout(curlTimerRef.current)
    setCurlCopied(true)
    curlTimerRef.current = setTimeout(() => setCurlCopied(false), 1500)
  }
  // handleCopyCurl is rebuilt every render; wrapping it keeps it out of the keydown effect's
  // deps (so it no longer forces a re-subscribe each render) while the shortcut still always
  // reads the latest request.
  const onCopyCurlShortcut = useEffectEvent(() => void handleCopyCurl())

  useEffect(() => {
    return () => { if (curlTimerRef.current) clearTimeout(curlTimerRef.current) }
  }, [])

  // The headers Send adds on its own (the auth's and the project's defaults): an Example's masked header
  // of that name is left out when it opens, since Send adds it again.
  const exampleInjectedHeaderKeys = useMemo(
    () => [
      ...projectDefaultHeaders.map((h) => h.key),
      ...authInjectionKeys(endpoint?.auth_type, endpoint?.auth_config, projectDefaultAuthType, projectDefaultAuthConfig).headers,
    ],
    [endpoint?.auth_type, endpoint?.auth_config, projectDefaultAuthType, projectDefaultAuthConfig, projectDefaultHeaders],
  )

  useEffect(() => {
    if (!endpoint) return
    // For history tabs, the draft is seeded from the history entry in the click handler (WorkspacePage),
    // not from the endpoint. The seed effect returns early for history tabs.
    if (isHistoryTab) return
    // Sanitize before this touches anything else: a row with a null key/value (seen in
    // the wild — nothing on the backend rejects it, UpdateEndpointRequest only checks
    // `headers`/`query_params` are arrays, not each item's shape) used to reach
    // `interpolate()` unchanged and crash the whole workspace with
    // "Cannot read properties of null (reading 'replace')" the moment this tab opened
    // (found live-testing this feature). Coercing to '' here, once, at the API boundary,
    // is cheaper than guarding every downstream reader.
    const sanitizedQueryParams = (endpoint.query_params ?? []).map((p) => ({
      key: p.key ?? '',
      value: p.value ?? '',
      enabled: p.enabled ?? true,
    }))
    const sanitizedHeaders = (endpoint.headers ?? []).map((h) => ({
      key: h.key ?? '',
      value: h.value ?? '',
      enabled: h.enabled ?? true,
    }))
    // Serialize persisted query params into the initial URL so ParamsEditor and the
    // URL bar start in sync. initDraft is idempotent — existing drafts are preserved.
    const enabledParams = sanitizedQueryParams.filter((p) => p.enabled && p.key.trim())
    const qs = enabledParams.map((p) => `${p.key.trim()}=${p.value}`).join('&')
    const url = qs ? `${endpoint.path}?${qs}` : endpoint.path
    // Seed persisted headers the same way (audit F-H3) — previously headers lived only
    // in this ephemeral draft and vanished on refresh/reopen since nothing here read
    // them back from the endpoint. queryParams/authType/authConfig seed the store's
    // shadow copies a manual Save reads (see useSaveEndpointDraft) so they're present
    // from tab-open regardless of which sub-tab the user actually visits. body/bodyMode
    // get the same treatment (2026-08-31) — the endpoint's body previously lived only in
    // this ephemeral draft too, so a typed-in request body silently reverted to empty
    // DTO-seeded field keys the moment the tab was closed and reopened.
    const headers = sanitizedHeaders.map((h) => ({ id: crypto.randomUUID(), ...h }))
    const seedDefaults = {
      method: endpoint.method,
      url,
      headers,
      queryParams: sanitizedQueryParams,
      pathParams: pickPathParams(endpoint.path, endpoint.path_params) ?? {},
      authType: endpoint.auth_type,
      authConfig: endpoint.auth_config,
      body: endpoint.body ?? '',
      bodyMode: openingBodyMode(endpoint.body_mode, endpoint.body) ?? undefined,
      chainRules: chainRulesFromEndpoint(endpoint.chain_rules),
    }
    if (isExampleTab) {
      // Waits for the example itself, and syncs against the example's version (not the
      // endpoint's) — editing the example reseeds this tab; endpoint edits never do.
      if (!example) return
      const exampleSeed = buildExampleDraftSeed(seedDefaults, example, exampleInjectedHeaderKeys)
      initDraft(tab.id, exampleSeed)
      syncDraftFromServer(tab.id, { ...exampleSeed, updatedAt: example.updated_at })
      // The saved response shows until the tab sends its own; editing the example swaps it for the new one.
      const savedResponse = exampleSavedResponse(example)
      const own = useExecutionStore.getState().tabs[tab.id]
      // Never over a Send's outcome (its response, an error raised before it went out, one in flight).
      const holdsOwn = own && (own.lastExecutedRequest || own.status === 'loading' || own.status === 'error' || (own.response && !own.response.saved))
      if (savedResponse && seededResponseVersion.current !== example.updated_at && !holdsOwn) {
        seededResponseVersion.current = example.updated_at
        useExecutionStore.getState().setSuccess(tab.id, savedResponse)
      }
      return
    }
    initDraft(tab.id, seedDefaults)
    // Reconciles this open tab with a change made elsewhere (e.g. Project Settings'
    // "remove string from all endpoints" bulk action) — previously the tab silently
    // kept showing whatever it had at open time until manually closed and reopened.
    // No-ops on its own when the tab has unsaved local edits or the endpoint's
    // `updated_at` hasn't actually moved since this tab's draft was last seeded.
    syncDraftFromServer(tab.id, { ...seedDefaults, updatedAt: endpoint.updated_at })
  }, [tab.id, endpoint, isExampleTab, isHistoryTab, example, exampleInjectedHeaderKeys, initDraft, syncDraftFromServer])

  // No more autosave (2026-08-30) — persistence requires the explicit Save button/
  // Ctrl+S below (`saveEndpointDraft`), which sends every endpoint-owned field at
  // once. `saveStatus` itself stays synced to the computed diff here rather than
  // being flagged by each editor individually — skipped mid-save so this doesn't
  // fight the in-flight 'saving' status `useSaveEndpointDraft` sets.
  // A member who cannot edit never carries an unsaved state here: their draft still
  // diffs locally (they still send what the tab shows) but `saveStatus` reads
  // `saved`, so no dot, close prompt or leave warning reaches them.
  // Any edit to the draft pins a preview tab — even for a viewer whose draft can
  // never be saved. `pinTab` is a no-op unless the tab is a preview, so an editor
  // or a non-preview tab is unaffected.
  useEffect(() => {
    if (!endpoint || isScratchCopy || saveStatus === 'saving') return
    const next = formChanges.length > 0 && canEdit ? 'unsaved' : 'saved'
    if (saveStatus !== next) setSaveStatus(tab.id, next)
    setDraftChanges(tab.id, formChanges)
    if (formChanges.length > 0) pinTab(tab.id)
  }, [endpoint, isScratchCopy, formChanges, saveStatus, tab.id, setSaveStatus, setDraftChanges, canEdit, pinTab])

  useEffect(() => {
    if (!isFocusedPane) return
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        if (tryTriggerEasterEgg(draftUrl ?? '')) return
        handleSend()
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'e' && !isHistoryTab) {
        const target = e.target as Element
        const inRequestArea = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
        if (inRequestArea) {
          e.preventDefault()
          setCurlEditMode((v) => !v)
        }
      }
      // Ctrl+Shift+C — Copy as cURL. Advertised in ShortcutsDialog since it shipped but
      // never actually wired to a key handler until now (2026-08-24 launch-readiness audit).
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault()
        onCopyCurlShortcut()
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
        // Always prevent the browser's own Save Page dialog in this workspace, even
        // when there's nothing pending — matches the affordance the Save button gives.
        e.preventDefault()
        if (saveStatus === 'unsaved' && canEdit) saveEndpointDraft()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleSend, draftUrl, saveStatus, saveEndpointDraft, canEdit, isHistoryTab, isFocusedPane])

  function handleDragStart(e: React.MouseEvent) {
    isDraggingRef.current = true
    e.preventDefault()

    function onMove(me: MouseEvent) {
      if (!isDraggingRef.current || !containerRef.current || !requestPaneRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      // A History tab has its send choice and What changed above the request pane, so the pane's own top is
      // the origin, not the container's.
      const paneTop = requestPaneRef.current.getBoundingClientRect().top
      const newHeight = me.clientY - paneTop
      const clamped = Math.max(MIN_REQUEST_HEIGHT, Math.min(rect.height - (paneTop - rect.top) - MIN_RESPONSE_HEIGHT, newHeight))
      setRequestResponseSplit(clamped)
    }

    function onUp() {
      isDraggingRef.current = false
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  if (!endpoint) {
    return (
      <div className="flex items-center justify-center py-12 h-full">
        <span className="text-xs text-muted-foreground">Loading endpoint…</span>
      </div>
    )
  }

  if (draftMethod === undefined) return null

  const layout = requestPaneLayout({ split: requestResponseSplit, started: hasSent, fullScreen })

  const activeMethod = draftMethod
  // Once the team has a real example of its own, there is nothing left to nudge; the generated
  // "From contract" ones every push rewrites don't count. Waits for the list so it never flashes.
  const showExampleNudge =
    exampleNudgeCandidate &&
    !contractNudgeDismissed &&
    endpointExamples !== undefined &&
    !endpointExamples.some((e) => !e.generated)
  // A 401 that went out with no auth at all (a History tab: what the replay carried; any other tab: what Send
  // adds) offers "Add auth", which opens the request's Auth tab (inside the side menu in full screen).
  const sendsNoAuth = responseResult?.status === 401 && (isHistoryTab
    ? sentAuth === 'none'
    : resolveEffectiveAuthConfig(sendAuthType, sendAuthConfig, projectDefaultAuthType, projectDefaultAuthConfig) === null
      && !Object.keys(lastExecutedRequest?.headers ?? {}).some((name) => name.toLowerCase() === 'authorization'))
  const addAuth = () => {
    setSubTab(tab.id, 'auth')
    if (fullScreen) setSideMenuOpen(true)
  }
  const fullScreenControls = (
    <FullScreenControls
      fullScreen={fullScreen}
      sideMenuOpen={sideMenuOpen}
      sideMenuId={sideMenuId}
      fullScreenButtonRef={fullScreenButtonRef}
      sideMenuToggleRef={sideMenuToggleRef}
      onToggleSideMenu={() => setSideMenuOpen(!sideMenuOpen)}
      onToggleFullScreen={fullScreen ? leaveFullScreen : enterFullScreen}
    />
  )
  const rowFullScreenControls = (
    <FullScreenControls
      fullScreen={fullScreen}
      sideMenuOpen={sideMenuOpen}
      sideMenuId={sideMenuId}
      fullScreenButtonRef={fullScreenButtonRef}
      sideMenuToggleRef={sideMenuToggleRef}
      onToggleSideMenu={() => setSideMenuOpen(!sideMenuOpen)}
      onToggleFullScreen={fullScreen ? leaveFullScreen : enterFullScreen}
      compactLabels
    />
  )
  // The response header's trailing actions. "Use this response" (a first Resource) lives in the summary card;
  // an endpoint that already has one keeps a re-save button here.
  const responseActions = (
    <>
      {responseResult?.status === 401 && inherited.area && isHistoryTab && !showsRecording && ownSave?.auth === 'login' && (
        <LogInAgainButton projectId={tab.projectId} areaId={inherited.area.id} />
      )}
      {responseResult?.status === 401 && getNewOAuth2Token && (
        <button
          className="h-7 px-2 text-xs font-medium text-primary bg-primary/6 dark:bg-primary/10 hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15 rounded-sm transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
          disabled={isLoading}
          aria-label="Get new token"
          title="Get new token"
          onClick={(event) => {
            const button = event.currentTarget
            void getNewOAuth2Token().then((result) => {
              if (result.ok) {
                void playEffect(button, 'token-refresh')
                toast.success('New token stored — send the request again')
              } else toast.error(`OAuth2 token: ${result.error}`)
            })
          }}
        >
          <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden @4xl:inline">Get new token</span>
        </button>
      )}
      {responseResult && responseResult.status > 0 && !showsSavedExample && (
        <>
          {/* Full screen hides the summary card's "Use this response", so a first Resource is offered here too. */}
          {canSaveAsResource && resourceActionsAllowed && !isHistoryTab && (!!endpoint.resource_id || fullScreen) && (
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-colors"
              onClick={() => setExtractOpen(true)}
              aria-label="Save as Resource"
              title="Save as Resource"
            >
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          )}
          {/* Hidden while the example nudge below offers the same action. */}
          {!showExampleNudge && (
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-colors"
              onClick={() => setSaveModalOpen(true)}
              aria-label="Save as example"
              title="Save as example"
            >
              <BookmarkPlus size={13} aria-hidden="true" />
            </button>
          )}
        </>
      )}
      {rowFullScreenControls}
    </>
  )
  // A source-managed endpoint's method and path are sync's: tried here for Send, never saved
  // (ADR 038 §2, F24-RUN). The hint names sync's values once the tab shows other ones.
  const sourceHintId = managed ? `${tab.id}-source-not-saved` : undefined
  const triedPath = getParamsBasePath(draftUrl ?? endpoint.path)
  const triesSourceFields = activeMethod !== endpoint.method || triedPath !== endpoint.path

  return (
    <HistoryChangesContext.Provider value={historyChanges}>
    <div
      ref={containerRef}
      className={cn('flex flex-col h-full', fullScreen && 'bg-background outline-none')}
      {...regionProps}
    >
      {/* ── History tab: where Send goes, and how much differs from the recording ──── */}
      {isHistoryTab && (
        <HistorySendMode
          mode={sendMode}
          onChange={(mode) => setHistorySendMode(tab.id, mode)}
          environmentName={currentEnvironmentName}
          production={currentEnvironmentName !== null && isProductionLikeEnvironment(currentEnvironmentName)}
          changeCount={historyChanges?.count ?? 0}
          changeDescriptions={historyChanges?.descriptions ?? []}
          onRevertAll={handleRevertAll}
        />
      )}
      {/* ── After History's Load into Run: how many rows changed (marked in the editors), one dismiss ──── */}
      {!isHistoryTab && historyLoad && historyChanges && !fullScreen && (historyChanges.count > 0 || historyLoad.pathWarnings.length > 0) && (
        <HistoryLoadChip
          changeCount={historyChanges.count}
          descriptions={historyChanges.descriptions}
          warnings={historyLoad.pathWarnings}
          onRevertAll={handleRevertAll}
          onDismiss={historyLoad.onDismiss}
        />
      )}
      {/* ── Request pane ──────────────────────────────────────────────────── */}
      <div
        ref={requestPaneRef}
        // Full screen: only the bar (method, address, Send) and the notes about the last Send stay, at their natural height.
        className={cn('flex flex-col overflow-y-auto', fullScreen && 'shrink-0 max-h-[50%]')}
        style={layout.request}
      >
        {/* The description + save-status/Save button that used to live in a dedicated row
            here now render in WorkspacePage's Run/Contract/Examples/History tab row instead
            — folding one full stacked band out of the Run view (2026-09-14 layout pass).
            `saveStatus`/`saveEndpointDraft` below are still used by the Ctrl+S handler. */}

        {/* ── Execution row ───────────────────────────────────────────────── */}
        {/* The request composer is the one thing this whole workspace exists to let you
            edit — it should outrank the metadata strip above and the sub-tabs below, not
            blend into them at the same bg-muted/10 weight everyone else uses (both design
            reviews' single most repeated point: "make the URL bar the star"). A real
            --background surface + a full-strength border + a soft lift give it more
            visual weight than its neighbors without touching any control's own size. */}
        {!curlEditMode && (
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border shrink-0 bg-muted/[0.03]">
            <div className="flex items-center flex-1 min-w-0 rounded-lg border border-border bg-background overflow-hidden shadow-sm focus-within:border-ring/60 focus-within:shadow-md transition-[border-color,box-shadow] dark:shadow-[0_0_0_1px_rgba(99,230,255,0.08),0_4px_16px_-6px_rgba(99,230,255,0.3)] dark:focus-within:shadow-[0_0_0_1px_rgba(99,230,255,0.3),0_4px_20px_-4px_rgba(99,230,255,0.4)]">
              {sourceHintId && (
                <NotSavedHint id={sourceHintId} className="pl-1.5">
                  A method or path you change here is used by Send only.
                  {triesSourceFields && (
                    <> Sync&apos;s value: <span className="font-mono">{endpoint.method} {endpoint.path}</span></>
                  )}
                </NotSavedHint>
              )}
              <MethodSelector tabId={tab.id} describedBy={sourceHintId} />
              <div className="w-px bg-border/50 self-stretch shrink-0" />
              <URLBar tabId={tab.id} projectId={tab.projectId} onSend={() => handleSend()} alsoSendTo={isScratchCopy ? undefined : { targets: compareTargets, onSend: handleSend }} isLoading={isLoading || secondBusy} onCancel={() => { cancel(); if (secondBusy) cancelSecond() }} resolvedBaseUrl={displayBaseUrl} baseUrlSource={displayBaseUrlSource} baseUrlDisabled={baseUrlDisabled} onToggleBaseUrl={() => toggleBaseUrlDisabled(tab.id)} inputClassName="border-0 shadow-none focus-visible:ring-0 rounded-none bg-transparent" onCopyCurl={(anchor) => void handleCopyCurl('curl', anchor)} onCopySnippet={handleCopyCurl} curlCopied={curlCopied} onToggleCurlPreview={() => setCurlPreviewOpen((v) => !v)} curlPreviewOpen={curlPreviewOpen} onEditCurl={isHistoryTab ? undefined : () => setCurlEditMode(true)} onPasteCurl={isHistoryTab ? undefined : handlePasteCurl} onOpenBaseUrlSettings={onOpenBaseUrlSettings} onOpenBaseUrlVariable={onOpenBaseUrlVariable} inputDescribedBy={sourceHintId} hideBaseUrl={isHistoryTab && !sendsCurrent} canEditBaseUrl={canEdit} />
            </div>
          </div>
        )}
        {!curlEditMode && isHistoryTab && recordedEntry && (
          <HistoryAddressStrip
            recordedAddress={recordedEntry.request.url}
            address={replayAddress}
            production={currentEnvironmentName !== null && isProductionLikeEnvironment(currentEnvironmentName)}
            addressKept={(sendsCurrent ? currentPreview?.addressNote : null) ?? (loginHeldBack ? 'login-held' : null)}
          />
        )}
        {/* ── Pre-flight refusal banner (2026-08-20 UX audit §19-4) ───────── */}
        {!curlEditMode && sendBlocked && unresolvedVariables.length > 0 && (
          <div role="alert" className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2 mx-3 mb-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-700 dark:text-red-400" />
            <p className="text-xs text-red-700 dark:text-red-400">
              Send blocked — {unresolvedVariables.length} unresolved variable
              {unresolvedVariables.length === 1 ? '' : 's'}:{' '}
              {unresolvedVariables.map((key, i) => (
                <span key={key}>
                  {i > 0 && ', '}
                  {key.startsWith(':') ? (
                    <button
                      type="button"
                      className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
                      onClick={() => showSubTab('params')}
                      title={`Open Params to set ${key}`}
                    >
                      {key}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
                      onClick={() => focusVariablesPanelOnKey(key, tab.projectId)}
                      title={`Open the Variables panel to define ${key.startsWith('{') ? key : `{{${key}}}`}`}
                    >
                      {key}
                    </button>
                  )}
                </span>
              ))}
              . Select an environment that defines{' '}
              {unresolvedVariables.length === 1 ? 'it' : 'them'}, or set it in the Variables
              panel. No request was sent.
            </p>
          </div>
        )}

        {/* ── `[redacted]` placeholders left in the request: paused, Send anyway (UX-send-redacted-placeholder) ── */}
        {!curlEditMode && redactedPaused && redactedFields.length > 0 && (
          <RedactedPlaceholderNote
            fields={redactedFields}
            onOpenField={(location) => showSubTab(location)}
            onSendAnyway={() => sendChecked(pausedTarget)}
          />
        )}

        {/* ── Empty-variable note: a warning, never a block (UX-variable-empty-resolves-green) ── */}
        {!curlEditMode && sentEmptyVariables.length > 0 && (
          <EmptyVariablesNote keys={sentEmptyVariables} projectId={tab.projectId} />
        )}

        {/* ── cURL edit mode — replaces execution row + sub-tabs ──────────── */}
        {curlEditMode && (
          <CurlEditMode
            // Always seeds from the live draft, never lastExecutedRequest — editing is
            // meant to build on the request as currently composed (including headers/body
            // typed but never sent), not silently discard those edits in favor of a stale
            // last-sent snapshot the moment Apply & Exit writes it back to the draft.
            initialCurl={buildCurl(draftAsCurlRequest)}
            onApply={handleApplyCurl}
            onCancel={() => setCurlEditMode(false)}
            onSend={handleSendFromCurl}
            isFocusedPane={isFocusedPane}
          />
        )}

        {/* ── cURL preview panel (opens via ChevronDown next to Terminal button) */}
        {!curlEditMode && curlPreviewOpen && (
          <CurlPreviewPanel
            curl={buildCurl(lastExecutedRequest ?? draftAsCurlRequest)}
            body={(lastExecutedRequest ?? draftAsCurlRequest).body}
            onClose={() => setCurlPreviewOpen(false)}
          />
        )}

        {/* ── Sub-tab strip + editors (shared with the full-screen side menu) ── */}
        {/* Only one visible mount per tab: full screen shows them in the side menu instead. */}
        <RequestEditors tab={tab} endpoint={endpoint} onNavigateToContract={onNavigateToContract} replacedHeaderIds={replacedByCurrentSettings.headerIds} hidden={curlEditMode || fullScreen} />
      </div>

      {/* ── Drag handle ───────────────────────────────────────────────────── */}
      {!fullScreen && (
        <div
          className="h-1 shrink-0 cursor-row-resize bg-border/40 hover:bg-primary/40 active:bg-primary/60 transition-colors"
          onMouseDown={handleDragStart}
          onDoubleClick={() => setRequestResponseSplit(null)}
          title="Drag to resize · Double-click to reset"
        />
      )}

      {/* ── Response pane (+ the full-screen request side menu beside it) ──── */}
      <div className="flex relative" style={layout.response}>
      <div
        data-focus-area="response"
        tabIndex={-1}
        className="flex-1 min-w-0 flex flex-col overflow-hidden border-t border-border outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/40"
      >
        {layout.collapsed && (
          <div className="@container flex items-center h-9 px-3 border-b border-border/50 shrink-0">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1 min-w-0 truncate">
              Response · nothing sent yet
            </span>
            <div className="flex items-center gap-1 whitespace-nowrap [&>button]:shrink-0">{fullScreenControls}</div>
          </div>
        )}
        {showExampleNudge && (
          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50 bg-muted/20 shrink-0">
            <span className="text-xs text-muted-foreground flex-1">
              {endpointManaged
                ? 'The code defines no response shape for this endpoint yet; the next push brings one in once the code returns a Resource. Save this response as an example so the team can see what it returns.'
                : 'Save this response as an example so the team can see what this endpoint returns. Defining its response shape needs edit access.'}
            </span>
            <button
              className="h-6 px-2 text-[11px] font-medium text-foreground hover:bg-muted rounded transition-colors"
              onClick={() => setSaveModalOpen(true)}
              aria-label="Save as example"
            >
              Save as Example
            </button>
            <button
              className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => dismissContractNudge(tab.id)}
              aria-label="Dismiss example nudge"
            >
              <X size={12} />
            </button>
          </div>
        )}
        <OAuth2SignInNotice className="px-3 py-1.5 border-b border-border/50 shrink-0" />
        <div className={layout.collapsed ? 'hidden' : 'flex-1 min-h-0 overflow-auto flex flex-col'}>
          {comparison ? (
            <CompareResponses
              key={tab.id}
              tabId={tab.id}
              projectId={tab.projectId}
              actions={layout.collapsed ? undefined : rowFullScreenControls}
              onClose={() => {
                dropComparison()
                // The close button goes with the view: focus moves to the response, not to the page.
                requestAnimationFrame(() => containerRef.current?.querySelector<HTMLElement>('[data-focus-area="response"]')?.focus())
              }}
            />
          ) : (
            <ResponseViewer
              tabId={tab.id}
              endpoint={endpoint}
              projectId={tab.projectId}
              extractionTabId={canEdit && !isScratchCopy && endpoint ? tab.id : undefined}
              onNavigateToContractField={onNavigateToContractField}
              trailingActions={layout.collapsed ? undefined : responseActions}
              onAddAuth={sendsNoAuth ? addAuth : undefined}
            />
          )}
        </div>
      </div>
      {fullScreen && sideMenuOpen && (
        <ResponseSideMenu
          id={sideMenuId}
          tab={tab}
          endpoint={endpoint}
          overlay={narrowWindow}
          curlEditMode={curlEditMode}
          onNavigateToContract={onNavigateToContract}
          replacedHeaderIds={replacedByCurrentSettings.headerIds}
          onClose={closeSideMenu}
        />
      )}
      </div>

      <SaveAsExampleModal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        endpointId={tab.endpointId}
        tabId={tab.id}
        contractSnapshot={contractSnapshot}
        credentialKeys={showsRecording ? endpointCredentialKeys : credentialKeys}
        prefill={showsRecording && recordedEntry ? { request: recordedEntry.request, response: recordedEntry.response } : undefined}
        recordedBody={!showsRecording && recordedEntry ? recordedEntry.request.body : null}
      />

      <ExtractResourceDialog
        open={extractOpen}
        onClose={() => setExtractOpen(false)}
        tabId={tab.id}
        endpointId={tab.endpointId}
        endpointName={endpoint.name}
        projectId={tab.projectId}
      />

      {productionRunDialog}
      {compareDialog}
      {comparison && comparison.secondState !== 'done' && (
        <CompareSender key={`${tab.id}:${comparison.queuedAt}`} tabId={tab.id} options={{ ...sendOptions, targetEnvironmentId: comparison.second.id }} />
      )}
    </div>
    </HistoryChangesContext.Provider>
  )
}
