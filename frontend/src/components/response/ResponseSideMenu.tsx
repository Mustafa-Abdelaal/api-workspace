import { useRef } from 'react'
import { Terminal, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { RESPONSE_SIDE_MENU_DEFAULT_WIDTH, useUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'
import { RequestEditors } from '@/features/request/components/RequestEditors'
import { ScratchpadEditors } from '@/features/request/components/ScratchpadEditors'

const MIN_WIDTH = 280

interface ResponseSideMenuProps {
  /** The id the toggle's `aria-controls` points at. */
  id: string
  tab: WorkspaceTab
  /** The tab's endpoint; null for the Scratchpad, which has none and shows its own Params / Headers / Body editors. */
  endpoint: Endpoint | null
  /** Below the narrow breakpoint the menu lies over the response instead of squeezing it. */
  overlay: boolean
  /** cURL edit mode replaces the editors in the bar above, so the menu says so instead of showing them. */
  curlEditMode: boolean
  onNavigateToContract?: () => void
  replacedHeaderIds?: string[]
  onClose: () => void
}

/**
 * The full-screen response's request side menu: the same editors the normal view shows, so a value can be
 * changed and sent again without leaving the response. An endpoint tab gets `RequestEditors` (Params / Headers /
 * Body / Auth / Extractions); the Scratchpad gets `ScratchpadEditors` (Params / Headers / Body). It is the ONE
 * visible mount of those editors for the tab while the response is full screen (the normal view's own is
 * hidden). Its width is dragged like the Variables panel's and kept in the UI store.
 */
export function ResponseSideMenu({ id, tab, endpoint, overlay, curlEditMode, onNavigateToContract, replacedHeaderIds, onClose }: ResponseSideMenuProps) {
  const width = useUIStore((s) => s.responseSideMenuWidth)
  const setWidth = useUIStore((s) => s.setResponseSideMenuWidth)
  const dragStartRef = useRef<{ startX: number; startWidth: number } | null>(null)

  function handleDragStart(e: React.MouseEvent) {
    e.preventDefault()
    dragStartRef.current = { startX: e.clientX, startWidth: width }

    function onMouseMove(ev: MouseEvent) {
      if (!dragStartRef.current) return
      const delta = dragStartRef.current.startX - ev.clientX
      const next = Math.max(MIN_WIDTH, Math.min(window.innerWidth * 0.7, dragStartRef.current.startWidth + delta))
      setWidth(Math.round(next))
    }

    function onMouseUp() {
      dragStartRef.current = null
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }

  return (
    <aside
      id={id}
      aria-label="Request editors"
      className={cn(
        // Never wider than 70%: a width stored on a wider monitor must not squeeze the response away.
        'flex shrink-0 bg-background max-w-[70%]',
        // Lies over the response, below its header row, so the Full screen and toggle buttons stay reachable.
        overlay && 'absolute top-9 bottom-0 right-0 z-30 max-w-[calc(100%-2rem)] shadow-lg',
      )}
      style={{ width }}
    >
      <div
        className="w-1 shrink-0 cursor-col-resize hover:bg-accent/50 transition-colors border-l border-border"
        onMouseDown={handleDragStart}
        onDoubleClick={() => setWidth(RESPONSE_SIDE_MENU_DEFAULT_WIDTH)}
        title="Drag to resize · Double-click to reset"
        role="separator"
        aria-label="Resize request editors"
      />
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden border-l border-border">
        <div className="flex items-center h-8 px-3 border-b border-border shrink-0">
          <h2 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">Request</h2>
          <button
            type="button"
            className="h-6 w-6 flex items-center justify-center rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            onClick={onClose}
            aria-label="Close request editors"
            title="Close request editors"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
          {curlEditMode && (
            <p className="p-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="The request is being edited as cURL in the bar above. Apply or cancel it to use these editors.">
              <Terminal size={12} aria-hidden="true" />
              cURL edit open
              <span className="sr-only">: the request is being edited as cURL in the bar above. Apply or cancel it to use these editors.</span>
            </p>
          )}
          {endpoint ? (
            <RequestEditors
              tab={tab}
              endpoint={endpoint}
              onNavigateToContract={onNavigateToContract}
              replacedHeaderIds={replacedHeaderIds}
              hidden={curlEditMode}
            />
          ) : (
            <ScratchpadEditors tabId={tab.id} hidden={curlEditMode} />
          )}
        </div>
      </div>
    </aside>
  )
}
