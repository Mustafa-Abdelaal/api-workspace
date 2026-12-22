import { useUIStore } from '@/lib/store'
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Bug, Check, Copy, Download, FoldVertical, History, KeyRound, Search, SendHorizonal, ShieldCheck, ShieldOff, Square, UnfoldVertical } from 'lucide-react'
import { cn } from '@/lib/utils'
import { announcedEmptyTabs, useExecutionStore } from '@/stores/executionStore'
import { useDriftValidation } from '@/hooks/useDriftValidation'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { DriftReport } from './DriftReport'
import { ContractChecklist } from './ContractChecklist'
import { ResponseBodyView } from './ResponseBodyView'
import { ResponseImageView } from './ResponseImageView'
import { ConnectionFailure } from './ConnectionFailure'
import { BROWSER_CONNECT_FAILED_MESSAGE } from '@/lib/requestDispatcher'
import { ResponseHeadersView } from './ResponseHeadersView'
import { ResponseCookiesView } from './ResponseCookiesView'
import { ResponseTimeBadge } from './ResponseTimeBadge'
import { parseResponseCookies } from '@/lib/parseSetCookie'
import { downloadResponseBody, responseBodyFileName } from '@/lib/downloadResponseBody'
import type { BodyMode } from './ResponseBodyView'
import { contractFieldMaxDepth } from '@/lib/responseContract'
import type { Endpoint } from '@/types/endpoint'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { parseJsonContainer } from '@/lib/readableJson'
import { redactSharedRequest } from '@/lib/headerDedupe'
import { MIN_MASKED_VALUE_LENGTH, maskUrl } from '@/lib/scenarioRunRedaction'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { copyToClipboard } from '@/lib/clipboard'
import { playEffect } from '@/lib/sakuga'
import { buildBugReport } from '@/lib/bugReport'

type ViewTab = 'body' | 'headers' | 'cookies' | 'validation'

interface ResponseViewerProps {
  tabId: string
  /** The endpoint under test: its linked Resource and response shape drive the drift check. */
  endpoint?: Endpoint | null
  /** Owning project, forwarded (with its governing environment) to the response tree's
   * "Use as variable" action — `null`/omitted for a scratchpad tab with no fixed project. */
  projectId?: string | null
  /** Opens the Contract tab and highlights the given field on the linked resource —
   * forwarded to the response tree's "View in contract" leaf action (2026-08-20 UX
   * audit §19/§20). Omitted disables the action. */
  onNavigateToContractField?: (resourceId: string, fieldName: string) => void
  /** The request panel's own actions (Save as Example, Full screen, the 401 sign-in buttons), shown at the end of the
   * response's one header row. Omitted for the Scratchpad, which has none of them. */
  trailingActions?: ReactNode
  /** Set while the response is a 401 that went out without auth: shows the amber "Add auth" key beside the status. */
  onAddAuth?: () => void
  /** The tab whose Extractions tab gets the rule when "Update on every send" is ticked
   * on a leaf's "Use as variable" popover. Forwarded to the response tree. */
  extractionTabId?: string
}

function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-700 dark:text-green-400'
  if (status < 400) return 'text-blue-700 dark:text-blue-400'
  if (status < 500) return 'text-yellow-700 dark:text-yellow-400'
  return 'text-red-700 dark:text-red-400'
}

/** Dark-mode-only chamfered "banner" tint for the status badge — the second of ADR-023
 *  §4's sanctioned "one or two high-emphasis dark-mode surfaces" (the Send button was
 *  the first). A result landing is exactly the "this matters" moment the reviews asked
 *  for (a Signal chamfer, not decoration); kept restrained per the design go-ahead —
 *  same geometry as SendButton's chamfer, low-opacity semantic tint, no glow. */
function statusBannerClass(status: number): string {
  if (status === 0) return 'dark:bg-muted-foreground/10'
  if (status < 300) return 'dark:bg-green-400/10'
  if (status < 400) return 'dark:bg-blue-400/10'
  if (status < 500) return 'dark:bg-yellow-400/10'
  return 'dark:bg-red-400/10'
}

function latencyColorClass(ms: number): string {
  if (ms < 200) return 'text-green-700 dark:text-green-400'
  if (ms < 800) return 'text-yellow-700 dark:text-yellow-400'
  return 'text-red-700 dark:text-red-400'
}

function formatBodySize(body: string): string {
  const bytes = new TextEncoder().encode(body).length
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export function ResponseViewer({ tabId, endpoint = null, projectId = null, onNavigateToContractField, trailingActions, onAddAuth, extractionTabId }: ResponseViewerProps) {
  const resourceId = endpoint?.resource_id ?? null
  const tabExecution = useExecutionStore((s) => s.tabs[tabId])
  const recorded = useExecutionStore((s) => s.recordedEntries[tabId])
  const setShowsRecorded = useExecutionStore((s) => s.setShowsRecorded)
  const { violations, checklist, requestFailed, contractUnavailable, notJsonReason } = useDriftValidation(tabId, endpoint)
  const { environmentId, environment } = useGoverningEnvironment(projectId)
  // Shares useGoverningEnvironment's own query key/cache for this project's environment list —
  // no extra request. Used only to know the list has loaded, so the From <name> marker can
  // also show when nothing is selected (No Environment), never while the list is still loading.
  const { isSuccess: environmentsLoaded } = useEnvironmentList(projectId ?? null)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const isSecretKey = useSecretKeyTest(projectId ?? selectedProjectId)
  // Shares useDriftValidation's own query key/cache for this resource's root fields —
  // no extra request. Only the root resource's fields are matched (see JsonTreeNode's
  // CONTRACT_FIELD_MAX_DEPTH), not nested resources it references.
  const { data: resourceFields } = useFieldListForResource(resourceId ?? null)
  const resourceFieldNames = useMemo(
    () => new Set((resourceFields ?? []).map((f) => f.name)),
    [resourceFields],
  )
  const [selectedTab, setViewTab] = useState<ViewTab>('body')
  // The summary card's drift line asks this panel to show Validation. Adjusted while rendering
  // (not in an effect) and remembered per request number so a remount never replays an old one.
  const validationTabRequest = useUIStore((s) => s.validationTabRequest)
  const [handledValidationRequest, setHandledValidationRequest] = useState(validationTabRequest?.n ?? 0)
  if (validationTabRequest && validationTabRequest.n !== handledValidationRequest) {
    setHandledValidationRequest(validationTabRequest.n)
    if (validationTabRequest.tabId === tabId && resourceId) setViewTab('validation')
  }
  const [bodyMode, setBodyMode] = useState<BodyMode>('pretty')
  const [copied, setCopied] = useState(false)
  const [reportCopied, setReportCopied] = useState(false)
  // The body search box: closed until the search icon (or Ctrl+F while focus is inside the response) opens it.
  const [searchOpen, setSearchOpen] = useState(false)
  // Counts every open request (icon or Ctrl+F), so asking again while the box is open focuses it again.
  const [searchFocusToken, setSearchFocusToken] = useState(0)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  function openSearch() {
    setSearchOpen(true)
    setSearchFocusToken((n) => n + 1)
  }
  // undefined until the first Expand/Collapse-all click — JsonTreeNode falls back to its
  // own depth-based default expansion while this stays undefined.
  const [expandToken, setExpandToken] = useState<number | undefined>(undefined)
  const [expandTarget, setExpandTarget] = useState(true)

  async function handleCopy(body: string, anchor: Element) {
    if (!(await copyToClipboard(body, anchor))) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  function handleExpandAll() {
    setExpandTarget(true)
    setExpandToken((t) => (t ?? 0) + 1)
  }

  function handleCollapseAll() {
    setExpandTarget(false)
    setExpandToken((t) => (t ?? 0) + 1)
  }

  // A History tab that has sent again can show the response it was recorded with instead of the
  // latest one: a recorded entry exists, it got a response (status !== 0), and the tab's last Send
  // used a different request than the one recorded (compared by identity, as HistoryTabHeader does).
  const canCompare =
    !!recorded &&
    recorded.status !== 0 &&
    !!tabExecution?.lastExecutedRequest &&
    tabExecution.lastExecutedRequest !== recorded.request
  const showRecorded = canCompare && tabExecution?.showsRecorded === true
  const response = showRecorded ? recorded.response : tabExecution?.response ?? null
  // The request that produced the response on screen (resolved URL + credential keys), kept across
  // loading/error so a Send's URL can be shown even after a stopped Send. Null for a saved Example
  // response, which has no sent request. The Recorded side of a History tab shows the recorded request.
  const sentRequest = response?.saved ? null : (showRecorded ? recorded.request : (tabExecution?.lastExecutedRequest ?? null))
  // The URL's Secret values: those it was sent with, plus any variable it used that has been switched
  // to Secret since (the Secret switch is read now, not as of the Send).
  const urlSecrets = [
    ...(tabExecution?.lastExecutedUrlSecrets ?? []),
    ...Object.entries(tabExecution?.lastExecutedUrlVariables ?? {}).filter(([key]) => isSecretKey(key)).map(([, value]) => value),
  ].filter((v) => v.length >= MIN_MASKED_VALUE_LENGTH)
  // Longest first, so a value that contains a shorter secret is masked whole.
  const sortedUrlSecrets = [...new Set(urlSecrets)].sort((a, b) => b.length - a.length)
  const calledUrl = sentRequest
    ? maskUrl(
        redactSharedRequest(
          { url: sentRequest.url, headers: {} },
          tabExecution?.lastExecutedCredentialKeys ?? { headers: [], query: [] },
        ).url,
        sortedUrlSecrets,
      )
    : null
  // Expand/Collapse all only mean something for an object or array tree — not for an
  // HTML/text body (2026-10-05 UX audit UX-response-extract-nonjson).
  const responseBody = response?.body
  const bodyHasJsonTree = useMemo(() => !!responseBody && parseJsonContainer(responseBody).ok, [responseBody])
  const errorMessage = showRecorded ? null : (tabExecution?.status === 'error' ? (tabExecution.error ?? 'Request failed') : null)
  // The user stopped the last Send: the tab shows what it showed before it, under a neutral note.
  const stopped = showRecorded ? false : (tabExecution?.stopped === true)

  const reportTitle = 'Copy bug report: Markdown with the request, response and cURL, credentials hidden'
  // A Send that got no answer is a bug to report too: this tab's own, or the one a History row recorded.
  const failedSend = !!sentRequest && (tabExecution?.errorAfterSend === true || (recorded?.status === 0 && sentRequest === recorded.request))

  async function handleCopyReport(anchor: Element) {
    if (!sentRequest) return
    // A History row's own request: its time is the row's, and the environment was never recorded.
    const fromRecording = !!recorded && sentRequest === recorded.request
    const context = tabExecution?.lastExecutedContext
    const report = buildBugReport({
      request: sentRequest,
      response,
      failure: fromRecording ? null : errorMessage,
      environmentName: fromRecording ? undefined : (context?.environmentName ?? null),
      sentAt: fromRecording ? recorded.timestamp : tabExecution?.lastExecutedAt,
      credentialKeys: tabExecution?.lastExecutedCredentialKeys,
      secretValues: [
        ...urlSecrets,
        ...(tabExecution?.lastExecutedBodySecrets ?? []),
        ...(context?.headerSecrets ?? []),
        ...Object.entries(context?.variables ?? {}).filter(([key]) => isSecretKey(key)).map(([, value]) => value),
      ],
      recording: recorded?.request,
    })
    if (!(await copyToClipboard(report, anchor))) return
    setReportCopied(true)
    setTimeout(() => setReportCopied(false), 1500)
  }

  // The anime effects: they play over the response panel (whichever branch below is showing) and on its status line.
  const panelRef = useRef<HTMLDivElement>(null)
  const statusRef = useRef<HTMLSpanElement>(null)
  const executionStatus = tabExecution?.status
  const connectFailed = errorMessage === BROWSER_CONNECT_FAILED_MESSAGE
  // What the previous render showed. A tab's first render only records it, so a tab opened with an old response
  // plays nothing; a response is announced once, keyed by its identity, not by every render.
  const seen = useRef<{ tabId: string; status: typeof executionStatus; response: object | null }>({
    tabId,
    status: executionStatus,
    response: tabExecution?.response ?? null,
  })
  useEffect(() => {
    const before = seen.current
    // The live response only: the Recorded side of a History tab must not replay the slam when toggled back.
    seen.current = { tabId, status: executionStatus, response: tabExecution?.response ?? null }
    if (before.tabId !== tabId || showRecorded) return
    if (executionStatus === 'loading' && before.status !== 'loading') void playEffect(panelRef.current, 'skeleton-in')
    // A fresh connection failure (a Send that just ended with no answer), not a tab that already showed one or a Stop.
    if (before.status === 'loading' && connectFailed && !stopped) void playEffect(panelRef.current, 'response-glitch')
    if (!response || response.saved || stopped || response === before.response) return
    if (before.status === 'loading') void playEffect(panelRef.current, 'load-done')
    if (statusRef.current) {
      void playEffect(statusRef.current, 'response-slam', { status: response.status, panel: panelRef.current })
    }
  }, [tabId, executionStatus, response, tabExecution?.response, showRecorded, stopped, connectFailed])

  // empty-appear: once per appearance of the empty panel in a tab. Not on a re-render, a tab switch back to a tab that
  // already showed it, or a remount of the viewer (the Run / Contract switch): the tab stays in `announcedEmptyTabs` until it
  // shows something else (a Send, a response, an error). A stopped Send returns to the empty panel but is not a fresh one.
  const showsEmpty = !response && !errorMessage && executionStatus !== 'loading' && !stopped && !showRecorded
  useEffect(() => {
    if (!showsEmpty) {
      announcedEmptyTabs.delete(tabId)
      return
    }
    if (announcedEmptyTabs.has(tabId)) return
    announcedEmptyTabs.add(tabId)
    void playEffect(panelRef.current, 'empty-appear')
  }, [tabId, showsEmpty])

  // Now | Recorded switch: only for a History tab that has sent again (canCompare). Which side is
  // shown is `showsRecorded` on the tab's execution record, toggled by setShowsRecorded.
  const compareSwitch = canCompare ? (
    <div className="flex items-stretch gap-0" role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Compare responses">
      <button
        role="tab"
        aria-selected={!showRecorded}
        onClick={() => setShowsRecorded(tabId, false)}
        className={cn(
          'px-3 text-xs font-medium border-b-2 transition-colors',
          showRecorded
            ? 'border-transparent text-muted-foreground hover:text-foreground'
            : 'border-foreground text-foreground',
        )}
        title="The response of this tab's latest Send"
      >
        Now
      </button>
      <button
        role="tab"
        aria-selected={showRecorded}
        onClick={() => setShowsRecorded(tabId, true)}
        className={cn(
          'px-3 text-xs font-medium border-b-2 transition-colors',
          showRecorded
            ? 'border-foreground text-foreground'
            : 'border-transparent text-muted-foreground hover:text-foreground',
        )}
        title="The response this History row was recorded with"
      >
        Recorded
      </button>
    </div>
  ) : null

  // Screen-reader status (WCAG 4.1.3), the Workflow run view's pattern: one live region that
  // stays mounted across the empty / error / result branches below, so a result landing, a
  // failure, a cancel or a pre-flight block is announced instead of appearing silently.
  const announcement = reportCopied
    ? 'Bug report copied'
    : stopped
    ? 'Request stopped'
    : errorMessage
    ? `Request failed: ${errorMessage}`
    : response
      ? `${response.status === 0 ? 'Error' : response.status} ${response.statusText}, ${response.saved ? '' : `${response.durationMs} ms, `}${formatBodySize(response.body)}`
      : ''
  const liveRegion = (
    <span className="sr-only" aria-live="polite" aria-atomic="true">
      {announcement}
    </span>
  )

  const stoppedNote = (what: string) => (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Square size={10} className="fill-current" aria-hidden="true" />
      <span>Request stopped — showing the last {what}</span>
    </div>
  )

  // The method and called URL, one muted line (its tooltip is the full URL). The error view shows it
  // too, but only for a failed Send: an error before dispatch holds an earlier Send's request.
  const calledUrlRow = calledUrl ? (
    <div className="flex items-baseline gap-1.5 min-w-0 max-w-full text-xs font-mono text-muted-foreground">
      <span className="shrink-0 font-medium">{sentRequest?.method}</span>
      <span className="truncate" title={calledUrl} data-testid="called-url">
        {calledUrl}
      </span>
    </div>
  ) : null

  // Without a response there is no tab row: the panel's own actions keep a slim row of their own.
  const actionsOnlyRow = trailingActions ? (
    <div className="@container flex items-center justify-end gap-1 h-9 px-3 border-b border-border/50 shrink-0 whitespace-nowrap [&>button]:shrink-0">
      {trailingActions}
    </div>
  ) : null

  if (errorMessage) {
    const isBrowserConnectFailure = errorMessage === BROWSER_CONNECT_FAILED_MESSAGE
    return (
      <>
        {liveRegion}
        {actionsOnlyRow}
        <div ref={panelRef} className="flex flex-col items-center justify-center py-8 gap-2 text-xs">
          {compareSwitch && <div className="flex justify-center pt-2">{compareSwitch}</div>}
          {stopped && stoppedNote('result')}
          {tabExecution?.errorAfterSend && calledUrlRow && <div className="flex max-w-full px-4">{calledUrlRow}</div>}
          {isBrowserConnectFailure ? (
            <ConnectionFailure />
          ) : (
            <>
              <span className="font-mono font-medium text-red-700 dark:text-red-400">Request Failed</span>
              <span className="text-muted-foreground text-center max-w-xs px-4">{errorMessage}</span>
            </>
          )}
          {failedSend && (
            <button
              type="button"
              className="h-7 px-2 flex items-center gap-1.5 rounded-sm border border-border text-muted-foreground hover:text-foreground transition-colors"
              onClick={(e) => handleCopyReport(e.currentTarget)}
              title={reportTitle}
            >
              {reportCopied ? <Check size={13} className="text-green-700 dark:text-green-400" /> : <Bug size={13} />}
              Copy bug report
            </button>
          )}
          {resourceId && requestFailed && (
            <div className="flex items-center gap-1.5 text-muted-foreground mt-1">
              <ShieldOff size={12} />
              <span>Contract not evaluated</span>
            </div>
          )}
        </div>
      </>
    )
  }

  if (!response) {
    return (
      <>
        {liveRegion}
        {actionsOnlyRow}
        <div ref={panelRef} className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          {compareSwitch && <div className="flex justify-center pt-2">{compareSwitch}</div>}
          <div className="relative flex items-center justify-center w-11 h-11 rounded-full border border-border bg-muted/40 dark:shadow-[0_0_16px_-4px_rgba(99,230,255,0.4)]">
            <SendHorizonal size={16} strokeWidth={1.75} className="text-muted-foreground" />
          </div>
          <div
            className="flex flex-col gap-0.5"
            title={stopped ? undefined : 'Send this request to inspect its status, body, headers and timing here.'}
          >
            <span className="text-xs font-medium text-foreground">{stopped ? 'Request stopped' : 'No response yet'}</span>
            {stopped && (
              <span className="text-[11px] text-muted-foreground max-w-56">
                No response came back. Send it again to inspect its status, body, headers and timing here.
              </span>
            )}
          </div>
        </div>
      </>
    )
  }

  const headerCount = Object.keys(response.headers).length
  const contentType =
    Object.entries(response.headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? null
  const cookies = parseResponseCookies(response.headers)
  // Pretty draws an image from its bytes (held in memory only); Raw keeps the text note.
  const mediaType = contentType?.split(';')[0].trim().toLowerCase() ?? ''
  const imageSrc =
    bodyMode === 'pretty' && response.bodyBase64 && mediaType.startsWith('image/') ? `data:${mediaType};base64,${response.bodyBase64}` : null
  // The Cookies tab exists only while the response set cookies; fall back to Body when it is gone.
  const viewTab: ViewTab =
    showRecorded && selectedTab === 'validation' ? 'body' : selectedTab === 'cookies' && cookies.length === 0 ? 'body' : selectedTab
  const hasResource = !!resourceId
  // A view tab click plays the swipe from the tab that was showing to the new one.
  const selectViewTab = (next: ViewTab, event: MouseEvent<HTMLElement>) => {
    if (next !== viewTab) {
      const from = event.currentTarget.parentElement?.querySelector('[role="tab"][aria-selected="true"]') ?? null
      void playEffect(event.currentTarget, 'subtab-switch', { from })
    }
    setViewTab(next)
  }
  const showTreeControls = viewTab === 'body' && bodyMode === 'pretty' && bodyHasJsonTree
  const showSearch = viewTab === 'body' && !!responseBody && (bodyMode === 'raw' || bodyHasJsonTree)

  return (
    <>
      {liveRegion}
      <div
        ref={panelRef}
        className="@container flex flex-col gap-2 p-2 flex-1 min-h-0"
        onKeyDown={(e) => {
          // Ctrl/Cmd+F opens the body search only while focus is inside the response, so the browser's own find
          // keeps working everywhere else — and on a body with no tree to search.
          if (showSearch && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
            e.preventDefault()
            openSearch()
          }
        }}
      >
        {stopped && stoppedNote('response')}
        {calledUrlRow}

      {/* One row: the sections, the status line, the view mode and the actions. */}
      <div className="flex items-stretch h-8 min-w-0 border-b border-border gap-0 whitespace-nowrap">
        {compareSwitch}
        <div className="flex items-stretch gap-0 shrink-0" role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Response sections">
          <button
            role="tab"
            aria-selected={viewTab === 'body'}
            onClick={(event) => selectViewTab('body', event)}
            className={cn(
              'px-3 text-xs font-medium border-b-2 transition-colors',
              viewTab === 'body'
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            Body
          </button>
          <button
            role="tab"
            aria-selected={viewTab === 'headers'}
            onClick={(event) => selectViewTab('headers', event)}
            className={cn(
              'px-3 text-xs font-medium border-b-2 transition-colors',
              viewTab === 'headers'
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            Headers ({headerCount})
          </button>
          {cookies.length > 0 && (
            <button
              role="tab"
              aria-selected={viewTab === 'cookies'}
              onClick={(event) => selectViewTab('cookies', event)}
              className={cn(
                'px-3 text-xs font-medium border-b-2 transition-colors',
                viewTab === 'cookies'
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              Cookies ({cookies.length})
            </button>
          )}
          {hasResource && !showRecorded && (
            <button
              role="tab"
              aria-selected={viewTab === 'validation'}
              onClick={(event) => selectViewTab('validation', event)}
              className={cn(
                'px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1',
                viewTab === 'validation'
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              Validation
              {requestFailed ? (
                <ShieldOff size={11} className="text-muted-foreground" aria-label="Contract not evaluated — request failed" />
              ) : contractUnavailable ? (
                <ShieldOff size={11} className="text-muted-foreground" aria-label="Contract not loaded — response not checked" />
              ) : notJsonReason ? (
                <ShieldOff size={11} className="text-muted-foreground" aria-label={`Not checked against the contract — ${notJsonReason}`} />
              ) : violations.length > 0 ? (
                <span className="px-1 rounded text-[10px] bg-yellow-500/20 text-yellow-800 dark:text-yellow-400" aria-label={`${violations.length} drift violations`}>
                  {violations.length}
                </span>
              ) : (
                <ShieldCheck size={11} className="text-green-700 dark:text-green-400" />
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 px-3 min-w-0 flex-1 overflow-hidden text-xs">
          <span
            ref={statusRef}
            className={cn(
              // whitespace-nowrap: a long/unusual server-supplied statusText wrapping to a
              // second line would clash with the chamfer clip-path below (only cuts the
              // element's own box, not each wrapped line) — hardening pass, 2026-09-14.
              'font-mono font-medium whitespace-nowrap truncate min-w-0 dark:px-2 dark:py-0.5 dark:rounded-none dark:[clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]',
              statusColorClass(response.status),
              statusBannerClass(response.status),
            )}
            aria-label="Response status code"
            title={`${response.status === 0 ? 'Error' : response.status} ${response.statusText}`}
          >
            {response.status === 0 ? 'Error' : response.status} {response.statusText}
          </span>
          {onAddAuth && response.status === 401 && (
            <button
              type="button"
              className="w-6 h-6 shrink-0 flex items-center justify-center text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 transition-colors rounded-sm"
              onClick={onAddAuth}
              aria-label="Add auth"
              title="No auth was sent: open the Auth tab"
            >
              <KeyRound size={13} aria-hidden="true" />
            </button>
          )}
          {!response.saved && (
            <ResponseTimeBadge
              durationMs={response.durationMs}
              timings={response.timings}
              className={latencyColorClass(response.durationMs)}
            />
          )}
          <span className="font-mono text-muted-foreground" aria-label="Response size">
            {formatBodySize(response.body)}
          </span>
          {tabExecution?.sentEnvironment &&
            !showRecorded &&
            ((environmentId && tabExecution.sentEnvironment.id !== environmentId) ||
              (!environmentId && environmentsLoaded)) && (
              <span
                className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400 whitespace-nowrap"
                aria-label="Sent with another environment"
                title={
                  environmentId
                    ? `Sent with ${tabExecution.sentEnvironment.name}; ${environment?.name ?? 'another environment'} is selected now`
                    : `Sent with ${tabExecution.sentEnvironment.name}; no environment is selected now`
                }
              >
                <History size={12} aria-hidden="true" />
                From {tabExecution.sentEnvironment.name}
              </span>
            )}
        </div>

        {viewTab === 'body' && (
          <div className="flex items-stretch gap-0 ml-auto shrink-0" role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Body view mode">
            {(['raw', 'pretty'] as BodyMode[]).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={bodyMode === m}
                onClick={() => setBodyMode(m)}
                className={cn(
                  'px-3 text-xs font-medium border-b-2 capitalize transition-colors',
                  bodyMode === m
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {m}
              </button>
            ))}
          </div>
        )}

        <div className={cn('flex items-center gap-1 pl-2 shrink-0 [&>button]:shrink-0', viewTab !== 'body' && 'ml-auto')}>
          {showSearch && (
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
              ref={searchButtonRef}
              onClick={openSearch}
              aria-label="Search response"
              title="Search response (Ctrl+F)"
            >
              <Search size={13} />
            </button>
          )}
          {showTreeControls && (
            <>
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
                onClick={handleExpandAll}
                aria-label="Expand all"
                title="Expand all"
              >
                <UnfoldVertical size={13} />
              </button>
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
                onClick={handleCollapseAll}
                aria-label="Collapse all"
                title="Collapse all"
              >
                <FoldVertical size={13} />
              </button>
            </>
          )}
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
            onClick={(e) => handleCopy(response.body, e.currentTarget)}
            aria-label="Copy response body"
            title="Copy response body"
          >
            {copied ? <Check size={13} className="text-green-700 dark:text-green-400" /> : <Copy size={13} />}
          </button>
          {sentRequest && (
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
              onClick={(e) => handleCopyReport(e.currentTarget)}
              aria-label="Copy bug report"
              title={reportTitle}
            >
              {reportCopied ? <Check size={13} className="text-green-700 dark:text-green-400" /> : <Bug size={13} />}
            </button>
          )}
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-sm"
            onClick={() =>
              downloadResponseBody(response.body, responseBodyFileName(endpoint?.name, contentType), contentType, response.bodyBase64)
            }
            aria-label="Save response body to a file"
            title="Save response body to a file"
          >
            <Download size={13} />
          </button>
          {trailingActions}
        </div>
      </div>

      {viewTab === 'body' && imageSrc && <ResponseImageView src={imageSrc} fallback={response.body} />}
      {viewTab === 'body' && !imageSrc && (
        <ResponseBodyView
          body={response.body}
          bodyMode={bodyMode}
          contentType={contentType}
          expandToken={expandToken}
          expandTarget={expandTarget}
          projectId={projectId}
          environmentId={environmentId}
          resourceId={resourceId}
          resourceFieldNames={resourceFieldNames}
          contractMaxDepth={endpoint ? contractFieldMaxDepth(endpoint) : undefined}
          onNavigateToContractField={onNavigateToContractField}
          extractionTabId={extractionTabId}
          searchOpen={searchOpen}
          searchFocusToken={searchFocusToken}
          viewState={{ tabId, response }}
          onSearchClose={() => {
            setSearchOpen(false)
            // The box holds focus as it goes: put it back on the always-visible search icon.
            searchButtonRef.current?.focus()
          }}
        />
      )}
      {viewTab === 'headers' && <ResponseHeadersView headers={response.headers} />}
      {viewTab === 'cookies' && <ResponseCookiesView cookies={cookies} />}
      {viewTab === 'validation' && hasResource && (
        <div className="flex flex-col gap-3">
          {requestFailed ? (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground">
              <ShieldOff size={14} />
              <span>
                Request failed ({response.status === 0 ? 'network error' : response.status}) — contract not
                evaluated.
              </span>
            </div>
          ) : contractUnavailable ? (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground">
              <ShieldOff size={14} />
              <span>Contract not loaded — the response was not checked against it.</span>
            </div>
          ) : notJsonReason ? (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground">
              <ShieldOff size={14} />
              <span>Not checked against the contract — {notJsonReason}.</span>
            </div>
          ) : violations.length > 0 ? (
            <DriftReport violations={violations} />
          ) : (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-green-700 dark:text-green-400">
              <ShieldCheck size={14} />
              <span>No contract violations — response matches the linked resource schema.</span>
            </div>
          )}
          <ContractChecklist entries={checklist} />
        </div>
      )}
      </div>
    </>
  )
}
