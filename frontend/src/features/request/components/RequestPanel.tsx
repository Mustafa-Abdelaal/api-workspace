import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import type { WorkspaceTab } from '@/lib/store'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useRequestExecution } from '@/features/request/hooks/useRequestExecution'
import { MethodSelector } from './MethodSelector'
import { URLBar } from './URLBar'
import { HeadersEditor } from './HeadersEditor'
import { BodyEditor } from './BodyEditor'
import { ResponseDisplay } from './ResponseDisplay'
import { SaveAsExampleModal } from './SaveAsExampleModal'

type SubTab = 'headers' | 'body'


interface RequestPanelProps {
  tab: WorkspaceTab
}

export function RequestPanel({ tab }: RequestPanelProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)

  const initDraft = useUIStore((s) => s.initDraft)
  // Read the active draft method so the Body tab tracks method-selector changes.
  // Also used as a draft-exists guard: undefined means the draft has not yet been
  // initialised (or was removed when the tab was closed).
  const draftMethod = useUIStore((s) => s.requestDrafts[tab.id]?.method)

  const { execute, isLoading } = useRequestExecution(tab.id)
  const responseResult = useUIStore((s) => s.responseResults[tab.id] ?? null)

  const [subTab, setSubTab] = useState<SubTab>('headers')
  const [saveModalOpen, setSaveModalOpen] = useState(false)

  // Initialise the draft once the endpoint is available. Idempotent — returns
  // immediately if a draft for this tabId already exists (switching back to a
  // previously opened tab never resets in-progress edits).
  useEffect(() => {
    if (!endpoint) return
    initDraft(tab.id, { method: endpoint.method, url: endpoint.path })
  }, [tab.id, endpoint, initDraft])

  if (!endpoint) {
    return (
      <div className="flex items-center justify-center py-12">
        <span className="text-xs text-muted-foreground">Loading endpoint…</span>
      </div>
    )
  }

  // Draft is absent during the brief window between endpoint load and initDraft
  // firing, or after closeTab clears it. Render nothing in either case — the
  // sub-components rely on a present draft and must not mount without one.
  if (draftMethod === undefined) return null

  const activeMethod = draftMethod
  const showBody = BODY_METHODS.has(activeMethod)

  return (
    <div className="flex flex-col">
      {/* ── Endpoint context row ──────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <MethodBadge method={endpoint.method} className="text-xs w-14 shrink-0" />
        <span className="font-mono text-xs text-foreground/80 truncate">{endpoint.path}</span>
        {endpoint.auth_required && (
          <span className="text-[10px] text-yellow-400 font-mono border border-yellow-400/30 rounded px-1 py-0.5 shrink-0">
            auth
          </span>
        )}
        {endpoint.description && (
          <span className="text-xs text-muted-foreground truncate ml-1">
            {endpoint.description}
          </span>
        )}
      </div>

      {/* ── Execution row ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <MethodSelector tabId={tab.id} />
        <URLBar tabId={tab.id} onSend={execute} isLoading={isLoading} />
      </div>

      {/* ── Sub-tab strip ─────────────────────────────────────────────────── */}
      <div
        className="flex items-stretch h-8 border-b border-border px-3 gap-0"
        role="tablist"
        aria-label="Request sections"
      >
        <button
          role="tab"
          aria-selected={subTab === 'headers'}
          className={cn(
            'px-3 text-xs font-medium border-b-2 transition-colors',
            subTab === 'headers'
              ? 'border-foreground text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
          onClick={() => setSubTab('headers')}
        >
          Headers
        </button>
        <button
          role="tab"
          aria-selected={subTab === 'body'}
          disabled={!showBody}
          className={cn(
            'px-3 text-xs font-medium border-b-2 transition-colors',
            'disabled:opacity-40 disabled:cursor-default',
            subTab === 'body'
              ? 'border-foreground text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
          onClick={() => { if (showBody) setSubTab('body') }}
        >
          Body
        </button>
      </div>

      {/* ── Sub-tab content ───────────────────────────────────────────────── */}
      {subTab === 'headers' ? (
        <HeadersEditor tabId={tab.id} />
      ) : (
        <BodyEditor tabId={tab.id} method={activeMethod} />
      )}

      {/* ── Response section ─────────────────────────────────────────────── */}
      <div className="border-t border-border mt-2">
        <div className="flex items-center px-3 py-1 border-b border-border/50">
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
            Response
          </span>
          {responseResult && responseResult.status > 0 && (
            <button
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setSaveModalOpen(true)}
              aria-label="Save as example"
            >
              Save as Example
            </button>
          )}
        </div>
        <ResponseDisplay tabId={tab.id} />
      </div>

      <SaveAsExampleModal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        endpointId={tab.endpointId}
        tabId={tab.id}
      />
    </div>
  )
}
