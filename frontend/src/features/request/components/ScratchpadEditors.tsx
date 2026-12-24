import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore, defaultRequestSubTab } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { HeadersEditor } from './HeadersEditor'
import { BodyEditor } from './BodyEditor'
import { ParamsEditor } from './ParamsEditor'
import { AuthPanel } from './AuthPanel'
import { RequestSettingsEditor } from './RequestSettingsEditor'
import type { EndpointAuthType } from '@/types/endpoint'

type SubTab = 'params' | 'headers' | 'body' | 'auth' | 'settings'

// The Scratchpad has no project to inherit from and no OAuth2 token storage: a token of your own only.
const SCRATCHPAD_AUTH_TYPES: EndpointAuthType[] = ['none', 'bearer', 'basic', 'api_key']

interface ScratchpadEditorsProps {
  tabId: string
  /** Renders nothing while true, but stays mounted so the Params count survives (cURL edit mode, full screen). */
  hidden?: boolean
}

/**
 * The Scratchpad's request editors: the Params / Headers / Body / Auth sub-tab strip and the editor it selects. It has no
 * endpoint behind it, so no Extractions, no contract notes and no project default headers, and its Auth is a token of
 * your own that is never saved (no Inherit, no OAuth 2.0; the counterpart of `RequestEditors`). The selected sub-tab lives in the UI store (`activeSubTab`) and the edits in the
 * tab's drafts, so the Scratchpad's own pane and the full-screen side menu share both. Only ONE mount may be visible
 * at a time (`ParamsEditor` keeps its rows in local state, and element ids would be duplicated): hide the other with
 * `hidden`. A fragment, so it lays out as direct children of whatever column the caller puts it in.
 */
export function ScratchpadEditors({ tabId, hidden = false }: ScratchpadEditorsProps) {
  const draftMethod = useUIStore((s) => s.requestDrafts[tabId]?.method)
  // Same rule as an endpoint tab: opens on Body for a method with one, Params otherwise
  // (initDraft records it), then keeps the user's pick for the session.
  const storedSubTab = useUIStore((s) => s.activeSubTab[tabId])
  const setActiveSubTab = useUIStore((s) => s.setActiveSubTab)
  const authDraft = useUIStore((s) => s.authDrafts[tabId])
  const [draftParamCount, setDraftParamCount] = useState(0)
  const waitSeconds = useUIStore((s) => s.requestDrafts[tabId]?.waitSeconds)

  if (hidden || draftMethod === undefined) return null

  const subTab: SubTab =
    storedSubTab === 'params' || storedSubTab === 'headers' || storedSubTab === 'body' || storedSubTab === 'auth' || storedSubTab === 'settings'
      ? storedSubTab
      : defaultRequestSubTab(draftMethod) === 'body' ? 'body' : 'params'
  const showBody = BODY_METHODS.has(draftMethod)
  // Same fallback as an endpoint tab: Body stays the stored pick, Params shows while the method has no body.
  const shownSubTab: SubTab = subTab === 'body' && !showBody ? 'params' : subTab

  return (
    <>
      {/* ── Sub-tab strip ───────────────────────────────────────────────── */}
      <div
        className="flex items-center h-8 border-b border-border px-3 gap-0.5 shrink-0"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Request sections"
      >
        {(['params', 'headers', 'body', 'auth', 'settings'] as SubTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={shownSubTab === t}
            disabled={t === 'body' && !showBody}
            className={cn(
              'px-2.5 h-6 rounded text-xs font-medium transition-colors capitalize disabled:opacity-40 disabled:cursor-default',
              shownSubTab === t
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
            )}
            onClick={() => { if (t !== 'body' || showBody) setActiveSubTab(tabId, t) }}
          >
            {t === 'params' && draftParamCount > 0 ? (
              <span className="flex items-center gap-1">
                Params
                <span className="px-1 rounded bg-background dark:bg-primary/20 text-primary text-[10px] font-mono">{draftParamCount}</span>
              </span>
            ) : t === 'settings' && waitSeconds ? (
              <span className="flex items-center gap-1">
                Settings{' '}
                <span className="px-1 rounded bg-background dark:bg-primary/20 text-primary text-[10px] font-mono">{waitSeconds}s</span>
              </span>
            ) : (
              t.charAt(0).toUpperCase() + t.slice(1)
            )}
          </button>
        ))}
      </div>

      {/* ── Sub-tab content ─────────────────────────────────────────────── */}
      {shownSubTab === 'params' && (
        <ParamsEditor endpoint={null} projectId="" tabId={tabId} onCountChange={setDraftParamCount} />
      )}
      {shownSubTab === 'headers' && (
        <HeadersEditor tabId={tabId} projectDefaultHeaders={[]} authType={authDraft?.authType ?? 'none'} authConfig={authDraft?.config ?? null} />
      )}
      {shownSubTab === 'body' && (
        <BodyEditor tabId={tabId} method={draftMethod} endpointId="" endpointName="Scratchpad" projectId="" />
      )}
      {shownSubTab === 'auth' && (
        <AuthPanel endpoint={null} projectId="" tabId={tabId} allowedTypes={SCRATCHPAD_AUTH_TYPES} savesToEndpoint={false} />
      )}
      {shownSubTab === 'settings' && <RequestSettingsEditor tabId={tabId} />}
    </>
  )
}
