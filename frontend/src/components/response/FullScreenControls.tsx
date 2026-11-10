import type { RefObject } from 'react'
import { Maximize2, Minimize2, PanelRightClose, PanelRightOpen } from 'lucide-react'

interface FullScreenControlsProps {
  fullScreen: boolean
  sideMenuOpen: boolean
  sideMenuId: string
  fullScreenButtonRef: RefObject<HTMLButtonElement | null>
  sideMenuToggleRef: RefObject<HTMLButtonElement | null>
  onToggleSideMenu: () => void
  onToggleFullScreen: () => void
}

/**
 * The response header's full-screen controls: the request side menu toggle and the "Esc to exit" hint (full screen
 * only) and the Full screen / Exit full screen button. Both buttons drop to their icon below 448px of the header
 * (the parent is an `@container`), keeping their aria-labels.
 */
export function FullScreenControls({ fullScreen, sideMenuOpen, sideMenuId, fullScreenButtonRef, sideMenuToggleRef, onToggleSideMenu, onToggleFullScreen }: FullScreenControlsProps) {
  return (
    <>
      {fullScreen && (
        <button
          ref={sideMenuToggleRef}
          type="button"
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-colors inline-flex items-center gap-1.5"
          aria-label="Request editors"
          aria-expanded={sideMenuOpen}
          aria-controls={sideMenuOpen ? sideMenuId : undefined}
          onClick={onToggleSideMenu}
          title={sideMenuOpen ? 'Hide the request editors' : 'Show the request editors'}
        >
          {sideMenuOpen ? <PanelRightClose className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <PanelRightOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span className="hidden @md:inline">Request editors</span>
        </button>
      )}
      {fullScreen && <span className="text-[11px] text-muted-foreground whitespace-nowrap">Esc to exit</span>}
      <button
        ref={fullScreenButtonRef}
        type="button"
        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm transition-colors inline-flex items-center gap-1.5"
        aria-label={fullScreen ? 'Exit full screen' : 'Full screen'}
        onClick={onToggleFullScreen}
        title={fullScreen ? 'Leave full screen (Esc)' : 'Show the response on the whole screen'}
      >
        {fullScreen ? <Minimize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span className="hidden @md:inline">{fullScreen ? 'Exit full screen' : 'Full screen'}</span>
      </button>
    </>
  )
}
