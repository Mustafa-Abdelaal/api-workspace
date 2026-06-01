import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { BODY_METHODS } from '@/lib/constants'
import type { WorkspaceTab } from '@/lib/store'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useExecuteRequest } from '@/hooks/useExecuteRequest'
import { MethodSelector } from './MethodSelector'
import { URLBar } from './URLBar'
import { HeadersEditor } from './HeadersEditor'
import { BodyEditor } from './BodyEditor'
import { ScriptsEditor } from './ScriptsEditor'
import { ResponseViewer } from '@/components/response/ResponseViewer'
import { SaveAsExampleModal } from './SaveAsExampleModal'

type SubTab = 'headers' | 'body' | 'scripts'

interface RequestPanelProps {
  tab: WorkspaceTab
  resolvedBaseUrl?: string
}

export function RequestPanel({ tab, resolvedBaseUrl = '' }: RequestPanelProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)

  const initDraft = useUIStore((s) => s.initDraft)
  const draftMethod = useUIStore((s) => s.requestDrafts[tab.id]?.method)

  const { execute, isLoading } = useExecuteRequest(tab.id, {
    authType: endpoint?.auth_type,
    authConfig: endpoint?.auth_config,
    endpointName: endpoint?.name,
    projectBaseUrl: resolvedBaseUrl,
  })

  const responseResult = useExecutionStore((s) => s.tabs[tab.id]?.response ?? null)

  const [subTab, setSubTab] = useState<SubTab>('headers')
  const [saveModalOpen, setSaveModalOpen] = useState(false)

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

  if (draftMethod === undefined) return null

  const activeMethod = draftMethod
  const showBody = BODY_METHODS.has(activeMethod)

  return (
    <div className="flex flex-col">
      {/* ── Endpoint context row ──────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <MethodBadge method={endpoint.method} className="text-xs w-14 shrink-0" />
        <span className="font-mono text-xs text-foreground/80 truncate">{endpoint.path}</span>
        {endpoint.auth_type !== 'none' && (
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
        <div className="flex items-center flex-1 min-w-0 rounded-lg border border-border/70 bg-muted/10 overflow-hidden focus-within:border-ring/50 transition-colors">
          <MethodSelector tabId={tab.id} />
          <div className="w-px bg-border/50 self-stretch shrink-0" />
          <URLBar tabId={tab.id} onSend={execute} isLoading={isLoading} resolvedBaseUrl={resolvedBaseUrl} inputClassName="border-0 shadow-none focus-visible:ring-0 rounded-none bg-transparent" />
        </div>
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
        <button
          role="tab"
          aria-selected={subTab === 'scripts'}
          className={cn(
            'px-3 text-xs font-medium border-b-2 transition-colors',
            subTab === 'scripts'
              ? 'border-foreground text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
          onClick={() => setSubTab('scripts')}
        >
          Scripts
        </button>
      </div>

      {/* ── Sub-tab content ───────────────────────────────────────────────── */}
      {subTab === 'headers' && <HeadersEditor tabId={tab.id} />}
      {subTab === 'body' && <BodyEditor tabId={tab.id} method={activeMethod} endpointId={tab.endpointId} />}
      {subTab === 'scripts' && <ScriptsEditor tabId={tab.id} />}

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
        <ResponseViewer tabId={tab.id} resourceId={endpoint.resource_id} />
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
