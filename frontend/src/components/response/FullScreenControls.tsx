import type { RefObject } from 'react'
import { Maximize2, Minimize2, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { useChangeMarks } from '@/components/journal/HistoryChangesContext'
import { ChangedDot } from '@/components/journal/ChangeMarks'
import { isMacPlatform } from '@/lib/platform'

interface FullScreenControlsProps {
  fullScreen: boolean
  sideMenuOpen: boolean
  sideMenuId: string
  fullScreenButtonRef: RefObject<HTMLButtonElement | null>
  sideMenuToggleRef: RefObject<HTMLButtonElement | null>
  onToggleSideMenu: () => void
  onToggleFullScreen: () => void
  /** In the response's one header row the labels wait for a wide row (896px), not 448px. */
  compactLabels?: boolean
}

/**
 * The response header's full-screen controls: the request side menu toggle (full screen only) and the Full screen /
 * Exit full screen button. Both buttons drop to their icon below 448px of the header (the parent is an
 * `@container`), keeping their aria-labels. Esc is in the tooltip only. With the side menu closed, a dot on the
 * toggle says the request still differs from the History recording (or from before a History load).
 */
export function FullScreenControls({ fullScreen, sideMenuOpen, sideMenuId, fullScreenButtonRef, sideMenuToggleRef, onToggleSideMenu, onToggleFullScreen, compactLabels = false }: FullScreenControlsProps) {
  const labelClass = compactLabels ? 'hidden @4xl:inline' : 'hidden @md:inline'
  const marks = useChangeMarks()
  return (
    <>
      {fullScreen && (
        <button
          ref={sideMenuToggleRef}
          type="button"
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-colors inline-flex items-center gap-1.5"
          aria-label={!sideMenuOpen && !!marks && marks.count > 0 ? `Request editors, changed from ${marks.baselineName}` : 'Request editors'}
          aria-expanded={sideMenuOpen}
          aria-controls={sideMenuOpen ? sideMenuId : undefined}
          onClick={onToggleSideMenu}
          title={sideMenuOpen ? 'Hide the request editors' : 'Show the request editors'}
        >
          {sideMenuOpen ? <PanelRightClose className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <PanelRightOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span className={labelClass}>Request editors</span>
          {!sideMenuOpen && !!marks && marks.count > 0 && <ChangedDot className="" />}
        </button>
      )}
      <button
        ref={fullScreenButtonRef}
        type="button"
        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-colors inline-flex items-center gap-1.5"
        aria-label={fullScreen ? 'Exit full screen' : 'Full screen'}
        onClick={onToggleFullScreen}
        title={fullScreen ? 'Leave full screen (Esc)' : `Full screen (${isMacPlatform() ? '⌥⇧F' : 'Alt+Shift+F'})`}
      >
        {fullScreen ? <Minimize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span className={labelClass}>{fullScreen ? 'Exit full screen' : 'Full screen'}</span>
      </button>
    </>
  )
}
