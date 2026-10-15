import { useCallback, useEffect, useRef, useState } from 'react'
import { useUIStore, defaultRequestSubTab, REQUEST_PANE_DEFAULT_HEIGHT } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { useExecuteRequest } from '@/hooks/useExecuteRequest'
import { useProductionRunGuard } from '@/hooks/useProductionRunGuard'
import { useSendActiveRequestCommand } from '@/hooks/useSendActiveRequestCommand'
import { BODY_METHODS } from '@/lib/constants'
import { buildCurl } from '@/lib/buildCurl'
import { MethodSelector } from './MethodSelector'
import { URLBar } from './URLBar'
import { HeadersEditor } from './HeadersEditor'
import { BodyEditor } from './BodyEditor'
import { ParamsEditor } from './ParamsEditor'
import { ResponseViewer } from '@/components/response/ResponseViewer'
import { RequestJournal } from '@/components/journal/RequestJournal'
import type { JournalEntry } from '@/types/execution'
import { handleTablistKeyDown } from '@/lib/tablistKeys'

const TAB_ID = 'scratchpad'
const MIN_REQUEST_HEIGHT = 100
const MIN_RESPONSE_HEIGHT = 200

type SubTab = 'params' | 'headers' | 'body'

export function ScratchpadPanel() {
  const initDraft = useUIStore((s) => s.initDraft)
  const loadFromHistory = useUIStore((s) => s.loadFromHistory)
  const draftMethod = useUIStore((s) => s.requestDrafts[TAB_ID]?.method)
  const draftUrl = useUIStore((s) => s.requestDrafts[TAB_ID]?.url)
  const draftHeaders = useUIStore((s) => s.requestDrafts[TAB_ID]?.headers ?? [])
  const draftBody = useUIStore((s) => s.requestDrafts[TAB_ID]?.body ?? '')
  const requestResponseSplit = useUIStore((s) => s.requestResponseSplit)
  const setRequestResponseSplit = useUIStore((s) => s.setRequestResponseSplit)
  const setCurlImportDialogOpen = useUIStore((s) => s.setCurlImportDialogOpen)
  const setCurlImportInitialInput = useUIStore((s) => s.setCurlImportInitialInput)

  const responseResult = useExecutionStore((s) => s.tabs[TAB_ID]?.response ?? null)

  const { execute, cancel, isLoading } = useExecuteRequest(TAB_ID, {})
  // Same project the request resolves against (useExecuteRequest falls back to the selected
  // one), so a write Send at a production-like environment asks first (UX-env-prod-send-unguarded).
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { guard: guardProductionRun, dialog: productionRunDialog } = useProductionRunGuard(selectedProjectId)
  const send = useCallback(() => {
    const method = useUIStore.getState().requestDrafts[TAB_ID]?.method ?? 'GET'
    guardProductionRun({ kind: 'send', method }, execute)
  }, [guardProductionRun, execute])
  // Search everywhere's "Send request" command — the same guarded path as the Send button.
  useSendActiveRequestCommand(TAB_ID, send)

  // Same rule as an endpoint tab: opens on Body for a method with one, Params otherwise
  // (initDraft records it), then keeps the user's pick for the session.
  const storedSubTab = useUIStore((s) => s.activeSubTab[TAB_ID])
  const setActiveSubTab = useUIStore((s) => s.setActiveSubTab)
  const subTab: SubTab =
    storedSubTab === 'params' || storedSubTab === 'headers' || storedSubTab === 'body'
      ? storedSubTab
      : defaultRequestSubTab(draftMethod ?? 'GET') === 'body' ? 'body' : 'params'
  const setSubTab = (t: SubTab) => setActiveSubTab(TAB_ID, t)
  const [draftParamCount, setDraftParamCount] = useState(0)

  const containerRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)

  useEffect(() => {
    initDraft(TAB_ID, { method: 'GET', url: '' })
  }, [initDraft])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        send()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [send])

  function handleLoadFromHistory(entry: JournalEntry) {
    loadFromHistory(TAB_ID, entry)
  }

  function handleSaveAsEndpoint() {
    const headersRecord: Record<string, string> = {}
    draftHeaders.filter((h) => h.enabled && h.key.trim()).forEach((h) => {
      headersRecord[h.key] = h.value
    })
    const curlStr = buildCurl({
      method: draftMethod ?? 'GET',
      url: draftUrl ?? '',
      headers: headersRecord,
      body: draftBody || null,
    })
    setCurlImportInitialInput(curlStr)
    setCurlImportDialogOpen(true)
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

  const showBody = BODY_METHODS.has(draftMethod)
  // Same fallback as an endpoint tab: Body stays the stored pick, Params shows while the method has no body.
  const shownSubTab: SubTab = subTab === 'body' && !showBody ? 'params' : subTab

  return (
    <div ref={containerRef} className="flex flex-col h-full">
      {/* ── Request pane ──────────────────────────────────────────────────── */}
      <div
        className="flex flex-col overflow-y-auto shrink-0"
        style={{ height: requestResponseSplit ?? REQUEST_PANE_DEFAULT_HEIGHT, minHeight: MIN_REQUEST_HEIGHT }}
      >
        {/* ── Context row ─────────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-3 py-1 border-b border-border/50 min-h-[26px] shrink-0">
          <span className="text-xs text-muted-foreground italic flex-1">Scratchpad — not saved</span>
          {responseResult && (
            <button
              className="shrink-0 h-6 px-2 text-[10px] font-medium text-primary border border-primary/40 rounded hover:bg-primary/6 dark:hover:bg-primary/10 transition-colors"
              onClick={handleSaveAsEndpoint}
              aria-label="Save as endpoint"
            >
              Save as Endpoint…
            </button>
          )}
        </div>

        {/* ── Execution row ───────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border shrink-0">
          <div className="flex items-center flex-1 min-w-0 rounded-lg border border-border/70 bg-muted/10 overflow-hidden focus-within:border-ring/50 transition-colors">
            <MethodSelector tabId={TAB_ID} />
            <div className="w-px bg-border/50 self-stretch shrink-0" />
            <URLBar
              tabId={TAB_ID}
              onSend={send}
              isLoading={isLoading}
              onCancel={cancel}
              inputClassName="border-0 shadow-none focus-visible:ring-0 rounded-none bg-transparent"
            />
          </div>
        </div>

        {/* ── Sub-tab strip ───────────────────────────────────────────────── */}
        <div
          className="flex items-center h-8 border-b border-border px-3 gap-0.5 shrink-0"
          role="tablist" onKeyDown={handleTablistKeyDown}
          aria-label="Request sections"
        >
          {(['params', 'headers', 'body'] as SubTab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={shownSubTab === t}
              disabled={t === 'body' && !showBody}
              className={`px-2.5 h-6 rounded text-xs font-medium transition-colors capitalize disabled:opacity-40 disabled:cursor-default ${
                shownSubTab === t
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50'
              }`}
              onClick={() => { if (t !== 'body' || showBody) setSubTab(t) }}
            >
              {t === 'params' && draftParamCount > 0 ? (
                <span className="flex items-center gap-1">
                  Params
                  <span className="px-1 rounded bg-background dark:bg-primary/20 text-primary text-[10px] font-mono">{draftParamCount}</span>
                </span>
              ) : (
                t.charAt(0).toUpperCase() + t.slice(1)
              )}
            </button>
          ))}
        </div>

        {/* ── Sub-tab content ─────────────────────────────────────────────── */}
        {shownSubTab === 'params' && (
          <ParamsEditor endpoint={null} projectId="" tabId={TAB_ID} onCountChange={setDraftParamCount} />
        )}
        {shownSubTab === 'headers' && (
          <HeadersEditor tabId={TAB_ID} projectDefaultHeaders={[]} authType="none" authConfig={null} />
        )}
        {shownSubTab === 'body' && (
          <BodyEditor tabId={TAB_ID} method={draftMethod} endpointId="" endpointName="Scratchpad" projectId="" />
        )}
      </div>

      {/* ── Drag handle ───────────────────────────────────────────────────── */}
      <div
        className="h-1 shrink-0 cursor-row-resize bg-border/40 hover:bg-primary/40 active:bg-primary/60 transition-colors"
        onMouseDown={handleDragStart}
        title="Drag to resize"
      />

      {/* ── Response pane ─────────────────────────────────────────────────── */}
      <div
        className="flex-1 flex flex-col overflow-hidden border-t border-border"
        style={{ minHeight: MIN_RESPONSE_HEIGHT }}
      >
        <div className="flex items-center px-3 py-1 border-b border-border/50 shrink-0">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
            Response
          </span>
        </div>
        <div className="flex-1 overflow-auto">
          <ResponseViewer tabId={TAB_ID} />
        </div>
        {/* No endpointId — the client-only local journal (Phase 6.2 P1-9), the only
            place ad-hoc requests get recorded since there's no server-side scope to
            log them against. */}
        <RequestJournal onLoadIntoRun={handleLoadFromHistory} />
      </div>
      {productionRunDialog}
    </div>
  )
}
