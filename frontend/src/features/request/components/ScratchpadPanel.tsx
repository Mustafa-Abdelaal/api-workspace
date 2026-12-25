import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useUIStore } from '@/lib/store'
import { requestPaneLayout, useHasSent, MIN_REQUEST_HEIGHT, MIN_RESPONSE_HEIGHT } from '@/lib/requestPaneLayout'
import type { WorkspaceTab } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { useExecuteRequest } from '@/hooks/useExecuteRequest'
import { useProductionRunGuard } from '@/hooks/useProductionRunGuard'
import { useSendActiveRequestCommand } from '@/hooks/useSendActiveRequestCommand'
import { buildCurl } from '@/lib/buildCurl'
import { buildSnippet, type SnippetFormat } from '@/lib/buildSnippet'
import { copyToClipboard } from '@/lib/clipboard'
import type { ParsedCurl } from '@/lib/parseCurl'
import { curlSourceRequest, draftFromParsedCurl } from '@/lib/curlDraft'
import { MethodSelector } from './MethodSelector'
import { URLBar } from './URLBar'
import { ScratchpadEditors } from './ScratchpadEditors'
import { CurlEditMode } from './CurlEditMode'
import { CurlPreviewPanel } from './CurlPreviewPanel'
import { SaveScratchpadDialog } from './SaveScratchpadDialog'
import { ResponseViewer } from '@/components/response/ResponseViewer'
import { ResponseSideMenu } from '@/components/response/ResponseSideMenu'
import { FullScreenControls } from '@/components/response/FullScreenControls'
import { useResponseFullScreen } from '@/hooks/useResponseFullScreen'
import { RequestJournal } from '@/components/journal/RequestJournal'
import type { JournalEntry } from '@/types/execution'
import { cn } from '@/lib/utils'

interface ScratchpadPanelProps {
  /** The quick-request tab this panel edits; several can be open at once. */
  tabId: string
  /** False in the pane that doesn't have focus in a split: its page-wide shortcuts then do nothing. */
  isFocusedPane?: boolean
}

export function ScratchpadPanel({ tabId, isFocusedPane = true }: ScratchpadPanelProps) {
  // What the full-screen side menu needs of a tab; a quick request has no project or endpoint.
  const sideMenuTab: WorkspaceTab = { type: 'scratchpad', id: tabId, endpointId: '', projectId: '' }
  const initDraft = useUIStore((s) => s.initDraft)
  const loadFromHistory = useUIStore((s) => s.loadFromHistory)
  const draftMethod = useUIStore((s) => s.requestDrafts[tabId]?.method)
  const draftUrl = useUIStore((s) => s.requestDrafts[tabId]?.url)
  const requestResponseSplit = useUIStore((s) => s.requestResponseSplit)
  const setRequestResponseSplit = useUIStore((s) => s.setRequestResponseSplit)
  const hasSent = useHasSent(tabId)
  const replaceDraft = useUIStore((s) => s.replaceDraft)
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)

  const lastExecutedRequest = useExecutionStore((s) => s.tabs[tabId]?.lastExecutedRequest ?? null)

  // The Auth tab's token of your own: a draft that is never saved (no endpoint behind the Scratchpad).
  const authDraft = useUIStore((s) => s.authDrafts[tabId])
  const { execute, cancel, isLoading, buildRequestPreview } = useExecuteRequest(tabId, {
    authType: authDraft?.authType,
    authConfig: authDraft?.config,
  })
  // Same project the request resolves against (useExecuteRequest falls back to the selected
  // one), so a write Send at a production-like environment asks first (UX-env-prod-send-unguarded).
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { guard: guardProductionRun, dialog: productionRunDialog } = useProductionRunGuard(selectedProjectId)
  const setPendingUrlBarFocusTabId = useUIStore((s) => s.setPendingUrlBarFocusTabId)
  const send = useCallback(() => {
    // Nothing to send: put the cursor in the address field instead of recording an empty request in History.
    if (!(useUIStore.getState().requestDrafts[tabId]?.url ?? '').trim()) {
      setPendingUrlBarFocusTabId(tabId)
      return
    }
    const method = useUIStore.getState().requestDrafts[tabId]?.method ?? 'GET'
    guardProductionRun({ kind: 'send', method }, execute)
  }, [tabId, guardProductionRun, execute, setPendingUrlBarFocusTabId])
  // Search everywhere's "Send request" command — the same guarded path as the Send button.
  useSendActiveRequestCommand(tabId, send)

  const containerRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)

  useEffect(() => {
    initDraft(tabId, { method: 'GET', url: '' })
  }, [initDraft, tabId])

  // Copy, preview and Edit as cURL, with the same shortcuts as an endpoint tab
  // (UX-scratchpad-no-curl-copy): built from what Send would fire, the last sent request first.
  const [curlCopied, setCurlCopied] = useState(false)
  const [curlPreviewOpen, setCurlPreviewOpen] = useState(false)
  const [curlEditMode, setCurlEditMode] = useState(false)
  const curlTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Full-screen response (UX-response-fullscreen), the same behaviour as an endpoint tab's: the workspace chrome is
  // hidden by WorkspacePage, this panel keeps the slim request bar and the response, and the editors move to the
  // side menu. The draft is the same either way, so entering and leaving loses nothing.
  const {
    fullScreen, enterFullScreen, leaveFullScreen, sideMenuOpen, setSideMenuOpen, closeSideMenu, narrowWindow,
    fullScreenButtonRef, sideMenuToggleRef, sideMenuId, regionProps,
  } = useResponseFullScreen(tabId, containerRef, curlPreviewOpen || curlEditMode)
  // Memoized so a built-in (`{{$guid}}`, …) keeps one value until the request changes, not one per render.
  const draftAsCurlRequest = useMemo(
    () => curlSourceRequest(buildRequestPreview()?.request, draftMethod ?? 'GET', draftUrl ?? ''),
    [buildRequestPreview, draftMethod, draftUrl],
  )

  async function handleCopyCurl(format: SnippetFormat = 'curl', anchor?: Element | null) {
    if (!(await copyToClipboard(buildSnippet(lastExecutedRequest ?? draftAsCurlRequest, format), anchor))) return
    if (curlTimerRef.current) clearTimeout(curlTimerRef.current)
    setCurlCopied(true)
    curlTimerRef.current = setTimeout(() => setCurlCopied(false), 1500)
  }
  const onCopyCurlShortcut = useEffectEvent(() => void handleCopyCurl())

  useEffect(() => {
    return () => { if (curlTimerRef.current) clearTimeout(curlTimerRef.current) }
  }, [])

  function handleApplyCurl(parsed: ParsedCurl) {
    replaceDraft(tabId, draftFromParsedCurl(parsed))
    setCurlEditMode(false)
  }

  function handleSendFromCurl(parsed: ParsedCurl) {
    handleApplyCurl(parsed)
    setTimeout(() => send(), 0)
  }

  useEffect(() => {
    if (!isFocusedPane) return
    function handleKeyDown(e: KeyboardEvent) {
      // Typing in a dialog over the Scratchpad (Save as Endpoint) never sends or toggles cURL behind it.
      const inDialog = e.target instanceof Element && e.target.closest('[role="dialog"]') !== null
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !inDialog) {
        e.preventDefault()
        send()
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'e' && !inDialog) {
        const target = e.target as Element
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
          e.preventDefault()
          setCurlEditMode((v) => !v)
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault()
        onCopyCurlShortcut()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [send, isFocusedPane])

  function handleLoadFromHistory(entry: JournalEntry) {
    loadFromHistory(tabId, entry)
  }

  function handleDragStart(e: React.MouseEvent) {
    isDraggingRef.current = true
    e.preventDefault()

    function onMove(me: MouseEvent) {
      if (!isDraggingRef.current || !containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const newHeight = me.clientY - rect.top
      const clamped = Math.max(MIN_REQUEST_HEIGHT, Math.min(rect.height - MIN_RESPONSE_HEIGHT, newHeight))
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

  if (draftMethod === undefined) return null

  const layout = requestPaneLayout({ split: requestResponseSplit, started: hasSent, fullScreen })

  return (
    <div ref={containerRef} className={cn('flex flex-col h-full', fullScreen && 'bg-background outline-none')} {...regionProps}>
      {/* ── Request pane ──────────────────────────────────────────────────── */}
      <div
        // Full screen: only the bar (method, address, Send) stays, at its natural height.
        className={cn('flex flex-col overflow-y-auto', fullScreen && 'shrink-0 max-h-[50%]')}
        style={layout.request}
      >
        {/* ── Context row ─────────────────────────────────────────────────── */}
        {!fullScreen && <div className="flex items-center gap-2 px-3 py-1 border-b border-border/50 min-h-[26px] shrink-0">
          <span className="text-xs text-muted-foreground italic flex-1">Scratchpad — not saved</span>
          <button
            className="shrink-0 h-6 px-2 text-[10px] font-medium text-primary border border-primary/40 rounded hover:bg-primary/6 dark:hover:bg-primary/10 transition-colors"
            onClick={() => setSaveDialogOpen(true)}
            aria-label="Save as endpoint"
          >
            Save as Endpoint…
          </button>
        </div>}

        {/* ── Execution row ───────────────────────────────────────────────── */}
        {!curlEditMode && <div className="flex items-center gap-2 px-3 py-2 border-b border-border shrink-0">
          <div className="flex items-center flex-1 min-w-0 rounded-lg border border-border/70 bg-muted/10 overflow-hidden focus-within:border-ring/50 transition-colors">
            <MethodSelector tabId={tabId} />
            <div className="w-px bg-border/50 self-stretch shrink-0" />
            <URLBar
              tabId={tabId}
              onSend={send}
              isLoading={isLoading}
              onCancel={cancel}
              inputClassName="border-0 shadow-none focus-visible:ring-0 rounded-none bg-transparent"
              onCopyCurl={(anchor) => void handleCopyCurl('curl', anchor)}
              onCopySnippet={handleCopyCurl}
              curlCopied={curlCopied}
              onToggleCurlPreview={() => setCurlPreviewOpen((v) => !v)}
              curlPreviewOpen={curlPreviewOpen}
              onEditCurl={() => setCurlEditMode(true)}
              onPasteCurl={handleApplyCurl}
              // No project behind the Scratchpad: a relative path has no Base URL to join, so no chip.
              hideBaseUrl
            />
          </div>
        </div>}

        {/* ── cURL edit mode — replaces the execution row and sub-tabs ────── */}
        {curlEditMode && (
          <CurlEditMode
            // Seeds from the live draft, like an endpoint tab, so unsent edits are kept.
            initialCurl={buildCurl(draftAsCurlRequest)}
            onApply={handleApplyCurl}
            onCancel={() => setCurlEditMode(false)}
            onSend={handleSendFromCurl}
            isFocusedPane={isFocusedPane}
          />
        )}

        {!curlEditMode && curlPreviewOpen && (
          <CurlPreviewPanel
            curl={buildCurl(lastExecutedRequest ?? draftAsCurlRequest)}
            body={(lastExecutedRequest ?? draftAsCurlRequest).body}
            onClose={() => setCurlPreviewOpen(false)}
          />
        )}

        {/* ── Sub-tab strip + editors (shared with the full-screen side menu) ── */}
        {/* Only one visible mount: full screen shows them in the side menu instead. */}
        <ScratchpadEditors tabId={tabId} hidden={curlEditMode || fullScreen} />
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
          <div className="@container flex items-center h-9 px-3 border-b border-border/50 shrink-0">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1 min-w-0 truncate">
              Response{layout.collapsed && ' · nothing sent yet'}
            </span>
            {/* Buttons never wrap inside the fixed-height row; they drop to their icon below 448px. */}
            <div className="flex items-center gap-1 whitespace-nowrap [&>button]:shrink-0">
              <FullScreenControls
                fullScreen={fullScreen}
                sideMenuOpen={sideMenuOpen}
                sideMenuId={sideMenuId}
                fullScreenButtonRef={fullScreenButtonRef}
                sideMenuToggleRef={sideMenuToggleRef}
                onToggleSideMenu={() => setSideMenuOpen(!sideMenuOpen)}
                onToggleFullScreen={fullScreen ? leaveFullScreen : enterFullScreen}
              />
            </div>
          </div>
          <div className={layout.collapsed ? 'hidden' : 'flex-1 min-h-0 overflow-auto flex flex-col'}>
            <ResponseViewer tabId={tabId} />
          </div>
          {/* No endpointId — the client-only local journal (Phase 6.2 P1-9), the only
              place ad-hoc requests get recorded since there's no server-side scope to
              log them against. */}
          {/* Part of the normal view: full screen gives the whole height to the response. */}
          {!fullScreen && <RequestJournal onLoadIntoRun={handleLoadFromHistory} />}
        </div>
        {fullScreen && sideMenuOpen && (
          <ResponseSideMenu
            id={sideMenuId}
            tab={sideMenuTab}
            endpoint={null}
            overlay={narrowWindow}
            curlEditMode={curlEditMode}
            onClose={closeSideMenu}
          />
        )}
      </div>
      {productionRunDialog}
      <SaveScratchpadDialog tabId={tabId} open={saveDialogOpen} onOpenChange={setSaveDialogOpen} />
    </div>
  )
}
