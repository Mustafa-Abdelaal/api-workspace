import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore, defaultRequestSubTab } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import type { Endpoint } from '@/types/endpoint'
import type { ProjectDefaultHeader } from '@/types/project'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useIsSourceManaged, useProjectIntegrations } from '@/features/projects/queries/useProjectIntegrations'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { describeAuthSource } from '@/lib/historySettings'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { HeadersEditor } from './HeadersEditor'
import { BodyEditor } from './BodyEditor'
import { ScriptsEditor } from './ScriptsEditor'
import { ParamsEditor } from './ParamsEditor'
import { AuthPanel } from './AuthPanel'

const NO_DEFAULT_HEADERS: ProjectDefaultHeader[] = []

interface RequestEditorsProps {
  tab: WorkspaceTab
  /** The tab's endpoint, already loaded (the Run view and the full-screen side menu both wait for it). */
  endpoint: Endpoint
  onNavigateToContract?: () => void
  /** Header rows the History tab's current settings replaced (from `useExecuteRequest`), marked in the Headers table. */
  replacedHeaderIds?: string[]
  /** Renders nothing while true, but stays mounted so the Params count survives (cURL edit mode replaces the editors). */
  hidden?: boolean
}

/**
 * The Run view's request editors: the Params / Headers / Body / Auth / Extractions sub-tab strip and the
 * editor it selects. The selected sub-tab lives in the UI store (`activeSubTab`, ADR 011) and the edits in
 * the tab's drafts, so the sub-tab selection and the edits are shared between mounts for one tab. Only ONE
 * mount per tab may be visible at a time: `ParamsEditor` keeps its rows in local state and re-reads the
 * address whenever the other mount changes it (a disabled row can be lost), and the element ids
 * (`header-enabled-<id>`, `<tabId>-query-keys-not-saved`) would be duplicated. Hide or unmount the other
 * mount (e.g. with `hidden`). A fragment, so it lays out as direct children of whatever column the caller
 * puts it in.
 */
export function RequestEditors({ tab, endpoint, onNavigateToContract, replacedHeaderIds, hidden = false }: RequestEditorsProps) {
  // An Example's or a History tab's request is a scratch copy of the endpoint's: edits are never saved back.
  const isHistoryTab = tab.type === 'history'
  const isScratchCopy = tab.type === 'example' || isHistoryTab
  const draftMethod = useUIStore((s) => s.requestDrafts[tab.id]?.method)
  // initDraft records the opening default; this fallback only covers the render before it.
  const subTab = useUIStore((s) => s.activeSubTab[tab.id] ?? defaultRequestSubTab(s.requestDrafts[tab.id]?.method ?? 'GET'))
  const setSubTab = useUIStore((s) => s.setActiveSubTab)
  const baseUrlDisabled = useUIStore((s) => s.baseUrlDisabled[tab.id] ?? false)
  const authDraft = useUIStore((s) => s.authDrafts[tab.id])
  const sendsCurrent = useUIStore((s) => isHistoryTab && (s.historySendModes[tab.id] ?? 'recorded') === 'current')
  const [draftParamCount, setDraftParamCount] = useState(0)

  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(tab.projectId)
  // Send uses the auth the Auth tab shows, unsaved edits included.
  const sendAuthType = authDraft?.authType ?? endpoint.auth_type
  const sendAuthConfig = authDraft?.config ?? endpoint.auth_config
  // What `inherit` sends here: the viewer's active login in this endpoint's area (ADR 039).
  const inherited = useInheritedAuth(tab.projectId, endpoint.id)
  const projectDefaultAuthType = inherited.authType

  // A source-managed endpoint's Form shows every request field: the team's saved value, else the contract's
  // sample (ADR 038 §4). Whether that is settled waits for the project's integrations, so the Body editor
  // doesn't seed DTO fields as team values in the meantime.
  const managed = useIsSourceManaged(isScratchCopy ? null : endpoint)
  const integrations = useProjectIntegrations(!isScratchCopy && endpoint.source ? tab.projectId : '')
  const managedKnown = isScratchCopy || (!endpoint.source || integrations.isSuccess || integrations.isError)
  const fieldNotes = isScratchCopy ? null : endpoint.field_notes ?? null

  if (hidden || draftMethod === undefined) return null

  const showBody = BODY_METHODS.has(draftMethod)
  // The stored pick survives a method change; only what's shown falls back to Params while
  // the method can't carry a body, so a POST→GET→POST round trip lands back on Body.
  const shownSubTab = subTab === 'body' && !showBody ? 'params' : subTab

  return (
    <>
      {/* ── Sub-tab strip ───────────────────────────────────────────────── */}
      <div
        className="flex items-center h-8 border-b border-border px-3 gap-0.5 shrink-0"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Request sections"
      >
        <button
          role="tab"
          aria-selected={shownSubTab === 'params'}
          className={cn(
            'px-2.5 h-6 rounded text-xs font-medium transition-colors flex items-center gap-1',
            shownSubTab === 'params'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => setSubTab(tab.id, 'params')}
        >
          Params
          {draftParamCount > 0 && (
            <span className="px-1 rounded bg-background dark:bg-primary/20 text-primary text-[10px] font-mono">
              {draftParamCount}
            </span>
          )}
        </button>
        <button
          role="tab"
          aria-selected={shownSubTab === 'headers'}
          className={cn(
            'px-2.5 h-6 rounded text-xs font-medium transition-colors',
            shownSubTab === 'headers'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => setSubTab(tab.id, 'headers')}
        >
          Headers
        </button>
        <button
          role="tab"
          aria-selected={shownSubTab === 'body'}
          disabled={!showBody}
          className={cn(
            'px-2.5 h-6 rounded text-xs font-medium transition-colors',
            'disabled:opacity-40 disabled:cursor-default',
            shownSubTab === 'body'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => { if (showBody) setSubTab(tab.id, 'body') }}
        >
          Body
        </button>
        <button
          role="tab"
          aria-selected={shownSubTab === 'auth'}
          className={cn(
            'px-2.5 h-6 rounded text-xs font-medium transition-colors flex items-center gap-1',
            shownSubTab === 'auth'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => setSubTab(tab.id, 'auth')}
        >
          Auth {(baseUrlDisabled || (isHistoryTab && !sendsCurrent)) && (
            <span className="px-1 rounded bg-muted-foreground/20 text-muted-foreground text-[10px] font-mono">
              off
            </span>
          )}
        </button>
        <button
          role="tab"
          aria-selected={shownSubTab === 'scripts'}
          className={cn(
            'px-2.5 h-6 rounded text-xs font-medium transition-colors',
            shownSubTab === 'scripts'
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
          )}
          onClick={() => setSubTab(tab.id, 'scripts')}
        >
          Extractions
        </button>
      </div>

      {/* ── Sub-tab content ─────────────────────────────────────────────── */}
      {shownSubTab === 'params' && <ParamsEditor endpoint={endpoint} projectId={tab.projectId} tabId={tab.id} fieldNotes={fieldNotes} sourceManaged={managed} onCountChange={setDraftParamCount} />}
      {shownSubTab === 'headers' && <HeadersEditor tabId={tab.id} projectId={tab.projectId} fieldNotes={fieldNotes} projectDefaultHeaders={isHistoryTab && !sendsCurrent ? NO_DEFAULT_HEADERS : projectDefaultHeaders} authType={isHistoryTab ? (sendsCurrent ? endpoint.auth_type : undefined) : sendAuthType} authConfig={isHistoryTab ? (sendsCurrent ? endpoint.auth_config : undefined) : sendAuthConfig} projectDefaultAuthType={isHistoryTab && !sendsCurrent ? undefined : projectDefaultAuthType} projectDefaultAuthConfig={isHistoryTab && !sendsCurrent ? undefined : inherited.authConfig} replacedHeaderIds={replacedHeaderIds} />}
      {shownSubTab === 'body' && <BodyEditor tabId={tab.id} method={draftMethod} endpointId={isHistoryTab ? undefined : tab.endpointId} endpointName={endpoint.name} projectId={tab.projectId} managed={managedKnown ? managed : null} fieldNotes={fieldNotes} onNavigateToContract={onNavigateToContract} />}
      {shownSubTab === 'auth' && isHistoryTab && !sendsCurrent && (
        <p className="p-3 text-xs text-muted-foreground">
          Send as recorded adds no authentication. The request goes out with the headers and parameters it holds,
          so a hidden credential is typed into its header or parameter on the Headers or Params tab.
        </p>
      )}
      {shownSubTab === 'auth' && sendsCurrent && (
        <p className="p-3 text-xs text-muted-foreground">
          {baseUrlDisabled
            ? 'The Base URL is switched off for this request, so no authentication is added.'
            : (() => {
                const source = describeAuthSource(endpoint.auth_type, inherited)
                return source
                  ? `Send uses ${source}, as the endpoint's own tab does. Its token is never shown here. Change the authentication on the endpoint's tab or in Project Settings; nothing is saved from this tab.`
                  : "This endpoint adds no authentication, so Send adds none. A credential is typed into a header or parameter on the Headers or Params tab."
              })()}
        </p>
      )}
      {shownSubTab === 'auth' && !isHistoryTab && <AuthPanel endpoint={endpoint} projectId={tab.projectId} tabId={tab.id} baseUrlDisabled={baseUrlDisabled} projectDefaultAuthType={projectDefaultAuthType} inheritedLabel={inherited.label} inheritedAreaId={inherited.area?.id ?? null} />}
      {shownSubTab === 'scripts' && <ScriptsEditor tabId={tab.id} endpoint={endpoint} />}
    </>
  )
}
